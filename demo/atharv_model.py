"""Checked native inference for Atharv's supplied archive-proxy models.

The author's feature construction is preserved in atharv_features.py. These
models estimate archive persistence under their frozen reference assumptions;
they do not establish calibrated business-survival probabilities.
"""
import hashlib
import json
from datetime import date
from functools import lru_cache
from pathlib import Path

from model_reliability import read_json_object

ROOT = Path(__file__).resolve().parents[1]


def resolve(value):
    path = Path(value)
    return path if path.is_absolute() else ROOT / path


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


class AtharvAFT:
    def __init__(self, bundle_path):
        import numpy as np
        import pandas as pd
        import xgboost as xgb
        from atharv_features import CompetitionIndex, build_tract_features

        self.bundle = read_json_object(bundle_path)
        bundle = self.bundle
        if (bundle.get('schema') != 'atharv-archive-prototype-v1'
                or bundle.get('verified_business_survival') is not False
                or bundle.get('production_allowed') is not False
                or bundle.get('ranking_weights') != {'survival': .6, 'cuisine_gap': .4}):
            raise ValueError('Expected the fixed 60/40 Atharv archive-prototype contract')
        self.paths = {}
        for name, item in bundle['sources'].items():
            path = resolve(item['path'])
            if digest(path) != item['sha256']:
                raise ValueError(f'Atharv source checksum mismatch: {name}')
            self.paths[name] = path
        if self.paths['feature_builder'].resolve() != Path(__file__).with_name('atharv_features.py').resolve():
            raise ValueError('Use the reviewed, supplied Atharv feature builder')
        self.metadata = read_json_object(self.paths['model_metadata'])
        self.columns = self.metadata['features']
        if (not isinstance(self.columns, list) or not self.columns
                or len(set(self.columns)) != len(self.columns)
                or self.metadata['horizon_years'] != 3. or self.metadata['aft_scale'] != 1.):
            raise ValueError('Invalid Atharv feature/horizon metadata')
        self.booster = xgb.Booster()
        self.booster.load_model(self.paths['model'])
        self.booster.set_param({'nthread': 1})
        native = json.loads(self.booster.save_config())['learner']
        distribution = native['objective'].get('aft_loss_param', {})
        if (self.booster.feature_names != self.columns
                or self.booster.num_boosted_rounds() != self.metadata['n_rounds']
                or native['objective']['name'] != 'survival:aft'
                or distribution.get('aft_loss_distribution') != 'normal'
                or float(distribution.get('aft_loss_distribution_scale', 0)) != self.metadata['aft_scale']):
            raise ValueError('Native Atharv model disagrees with its metadata')
        self.master = pd.read_csv(self.paths['master'], low_memory=False)
        ids = self.master.geoid.astype(str)
        if ids.duplicated().any() or not ids.str.fullmatch(r'36(?:005|047|061|081|085)\d{6}').all():
            raise ValueError('Atharv master needs unique NYC tract identities')
        self.context = build_tract_features(self.master).replace([np.inf, -np.inf], np.nan)
        life = pd.read_csv(self.paths['lifespans'], low_memory=False)
        for column in ('open_date', 'close_date', 'last_snapshot'):
            values = pd.to_datetime(life[column], format='mixed', errors='coerce')
            if (life[column].notna() & values.isna()).any():
                raise ValueError(f'Invalid source dates in Atharv {column}')
            life[column] = values
        self.snapshot = pd.Timestamp(self.metadata['latest_snapshot'])
        if self.snapshot.date() > date.today():
            raise ValueError('Atharv snapshot cannot be in the future')
        self.competition = CompetitionIndex(life, self.snapshot)
        self.frame = self.context.copy()
        self.frame['is_chain'] = 0
        self.frame['open_year'] = self.metadata['reference_open_year']
        self.frame['competitors_400m_at_open'] = [
            self.competition.count(lat, lon, self.snapshot)
            for lat, lon in zip(self.master.centroid_latitude, self.master.centroid_longitude)]
        self.model_id = 'atharv-' + bundle['candidate'] + '-aft-' + digest(self.paths['model'])[:12]
        self._predictions = {}

    def probabilities(self, frame):
        import numpy as np
        import xgboost as xgb
        from scipy.special import ndtr

        matrix = xgb.DMatrix(frame[self.columns].astype(float).to_numpy(), feature_names=self.columns)
        times = self.booster.predict(matrix)
        values = 1 - ndtr((np.log(self.metadata['horizon_years']) - np.log(np.clip(times, 1e-6, None))) / self.metadata['aft_scale'])
        if not np.isfinite(values).all() or ((values < 0) | (values > 1)).any():
            raise ValueError('Atharv native inference produced invalid values')
        return values

    def predict(self, rows):
        import pandas as pd
        from evidence_policy import THRESHOLDS

        ids = list(dict.fromkeys(str(row['geoid']) for row in rows))
        available = self.frame.loc[self.frame.index.intersection([int(value) for value in ids])]
        coverage = available[self.columns].notna().mean(axis=1)
        available = available.loc[coverage >= THRESHOLDS['minimum_model_feature_coverage']]
        if available.empty:
            return {}
        missing = available.loc[~available.index.isin(self._predictions)]
        values = self.probabilities(missing) if not missing.empty else []
        feature_rows = missing[self.columns].to_numpy(float)
        for geoid, value, vector in zip(missing.index, values, feature_rows):
            self._predictions[geoid] = {'status': 'available', 'probability': float(value),
                'horizon_years': 3, 'model_version': self.model_id,
                'target': 'archive_persistence_proxy', 'verified_business_survival': False,
                'source_type': 'atharv_archive_proxy_aft',
                'assessment_type': 'Atharv archive-persistence proxy',
                'feature_coverage': float(coverage.loc[geoid]),
                'features': {key: float(number) if pd.notna(number) else None
                             for key, number in zip(self.columns, vector)},
                'feature_transform': 'Original Atharv feature construction; selected density/count fields log1p',
                'reference_open_year': self.metadata['reference_open_year'],
                'prediction_date': date.today().isoformat(),
                'archive_snapshot': self.metadata['latest_snapshot'],
                'context_observed_through': None,
                'context_vintage': 'Pinned author master; source vintages vary and opening-date availability is unverified',
                'assumptions': {'is_chain': 0, 'open_year': self.metadata['reference_open_year']},
                'provenance': [{'source': 'Pinned author handoff master and archive inventory',
                                'archive_snapshot': self.metadata['latest_snapshot'],
                                'observed_through': None,
                                'master_sha256': self.bundle['sources']['master']['sha256'],
                                'point_in_time_training_features_verified': False}]}
        return {str(geoid): {**self._predictions[geoid], 'prediction_date': date.today().isoformat(),
                            'features': dict(self._predictions[geoid]['features']),
                            'provenance': [dict(item) for item in self._predictions[geoid]['provenance']]}
                for geoid in available.index}

    def predict_listings(self, listings):
        """Author-parity path; property geometry is separate from inherited tract scores."""
        rows = listings.join(self.context.drop(columns=['borough']), on='geoid', rsuffix='_tract').copy()
        if rows.nta_code.isna().any():
            raise ValueError('Listing lacks a tract in the pinned author context')
        rows['is_chain'] = 0
        rows['open_year'] = self.metadata['reference_open_year']
        rows['competitors_400m_at_open'] = [self.competition.count(lat, lon, self.snapshot)
                                            for lat, lon in zip(rows.latitude, rows.longitude)]
        rows['survival_3yr'] = self.probabilities(rows)
        return rows.sort_values(['survival_3yr', 'property_id'], ascending=[False, True])


@lru_cache(maxsize=3)
def _load(path, signature):
    return AtharvAFT(path)


def state(bundle_path):
    path = resolve(bundle_path)
    bundle = read_json_object(path)
    if not isinstance(bundle.get('sources'), dict) or not all(isinstance(item, dict) for item in bundle['sources'].values()):
        raise ValueError('Expected Atharv source objects')
    paths = [path, *[resolve(item['path']) for item in bundle['sources'].values()]]
    signature = tuple((str(item.resolve()), item.stat().st_mtime_ns, item.stat().st_size,
                       item.stat().st_ino, item.stat().st_ctime_ns) for item in paths)
    engine = _load(str(path.resolve()), signature)
    return engine, {'status': 'available', 'source_type': 'atharv_archive_proxy_aft',
            'model_version': engine.model_id, 'candidate': bundle['candidate'],
            'artifact_id': hashlib.sha256(repr(signature).encode()).hexdigest(),
            'label': 'Atharv fixed 60/40 archive-proxy model connected',
            'ranking_mode': 'survival_cuisine_gap', 'horizon_years': 3,
            'assessment_type': 'Experimental archive-proxy / cuisine-gap ranking',
            'local_research_only': True, 'verified_business_survival': False,
            'price_affects_cuisine_gap': False,
            'limitations': ['Archive disappearance is a closure proxy, not verified closure.',
                           'Frozen current-context features are not verified opening-date measurements.',
                           'Reference opening year and independent-restaurant assumptions are retained.',
                           'Property ranks inherit tract context; author listing parity is verified separately.']}
