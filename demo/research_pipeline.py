"""Explicit local-only connection of audited archive-proxy AFT and cuisine gaps.

This adapter does not satisfy or bypass the verified-lifespan training contract.
It exposes a separately labeled research endpoint using existing frozen artifacts.
"""
import hashlib
import json
from bisect import bisect_left, bisect_right
from datetime import date
from functools import lru_cache
from pathlib import Path

from model_reliability import read_json_object

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def resolve(path):
    path = Path(path)
    return path if path.is_absolute() else ROOT / path


def requested(config):
    try:
        return bool(read_json_object(config).get('research_bundle'))
    except (OSError, ValueError, TypeError):
        return False


class ResearchAFT:
    def __init__(self, bundle_path, prediction_date):
        import xgboost as xgb
        from features import HISTORICAL_FEATURES, load_historical_snapshots
        self.bundle = read_json_object(bundle_path)
        b = self.bundle
        if (b.get('schema') != 'local-archive-proxy-two-stage-v1'
                or b.get('local_research_only') is not True
                or b.get('verified_business_survival') is not False
                or b.get('ranking_weights') != {'survival': .6, 'cuisine_gap': .4}):
            raise ValueError('Expected explicit local research two-stage contract')
        for name, item in b['sources'].items():
            path = resolve(item['path'])
            if digest(path) != item['sha256']:
                raise ValueError(f'Research source checksum mismatch: {name}')
        self.paths = {name: resolve(item['path']) for name, item in b['sources'].items()}
        meta = read_json_object(self.paths['model_metadata'])
        audit = read_json_object(self.paths['assessment_validation'])
        lock = read_json_object(self.paths['assessment_lock'])
        native = self.paths['model']
        if (audit.get('status') != 'passed' or audit.get('reserved_used_for_training') != 0
                or audit.get('artifact_sha256', {}).get(native.name) != digest(native)
                or audit['artifact_sha256'].get(self.paths['model_metadata'].name) != digest(self.paths['model_metadata'])
                or meta.get('assessment_lock_sha256') != digest(self.paths['assessment_lock'])
                or meta.get('training_role') != 'development_only'
                or meta.get('production_allowed') is not False or lock.get('production_allowed') is not False):
            raise ValueError('Research artifact does not match its frozen assessment audit')
        expected = ['dated_' + name for name in HISTORICAL_FEATURES]
        self.booster = xgb.Booster()
        self.booster.load_model(native)
        self.booster.set_param({'nthread': 1})
        config = json.loads(self.booster.save_config())['learner']
        distribution = config['objective'].get('aft_loss_param', {})
        if (self.booster.feature_names != expected or meta['features'] != expected
                or config['objective']['name'] != 'survival:aft'
                or distribution.get('aft_loss_distribution') != 'normal'
                or float(distribution.get('aft_loss_distribution_scale', 0)) != 1.):
            raise ValueError('Expected the evaluated four-feature normal AFT model')
        self.columns = expected
        self.prediction_date = prediction_date
        self.snapshots = load_historical_snapshots([resolve(p) for p in b['snapshots']],
                                                  resolve(b.get('data_dir', 'data')), prediction_date)
        self.model_id = 'archive-proxy-aft-' + digest(native)[:12]

    def predict(self, rows):
        import numpy as np
        import pandas as pd
        import xgboost as xgb
        from features import HISTORICAL_FEATURES, build_historical_features
        from train_survival import survival_prob
        baselines = pd.DataFrame([{'geoid': str(row['geoid']), 'open_date': self.prediction_date} for row in rows])
        if baselines.empty:
            return {}
        features, provenance = build_historical_features(baselines, self.snapshots)
        features = features.replace([np.inf, -np.inf], np.nan)
        usable = features.notna().mean(axis=1) >= .75
        if not usable.any():
            return {}
        matrix = xgb.DMatrix(features.loc[usable].to_numpy(float), feature_names=self.columns)
        values = survival_prob(self.booster.predict(matrix), 3., 1.)
        output = {}
        for index, value in zip(features.index[usable], values):
            if not np.isfinite(value) or not 0 <= value <= 1:
                raise ValueError('Invalid archive-proxy probability')
            output[baselines.loc[index, 'geoid']] = {
                'status': 'available', 'probability': float(value), 'horizon_years': 3,
                'model_version': self.model_id, 'prediction_date': self.prediction_date,
                'target': 'archive_persistence_proxy', 'verified_business_survival': False,
                'assessment_type': 'Experimental archive-persistence estimate',
                'feature_coverage': float(features.loc[index].notna().mean()),
                'features': {name: float(features.loc[index, name]) if pd.notna(features.loc[index, name]) else None
                             for name in HISTORICAL_FEATURES},
                'feature_transform': 'log1p',
                'provenance': provenance[index * len(HISTORICAL_FEATURES):(index + 1) * len(HISTORICAL_FEATURES)]}
        return output


@lru_cache(maxsize=2)
def _load(bundle_path, prediction_date, signature):
    return ResearchAFT(bundle_path, prediction_date)


def state(bundle_path, prediction_date=None):
    path = resolve(bundle_path)
    prediction_date = prediction_date or date.today().isoformat()
    bundle = read_json_object(path)
    if (not isinstance(bundle.get('sources'), dict)
            or not all(isinstance(item, dict) for item in bundle['sources'].values())
            or not isinstance(bundle.get('snapshots'), list)):
        raise ValueError('Expected research source objects and a snapshot list.')
    paths = [path] + [resolve(item['path']) for item in bundle['sources'].values()]
    paths += [resolve(p) for p in bundle['snapshots']]
    data_dir = resolve(bundle.get('data_dir', 'data'))
    for manifest in bundle['snapshots']:
        content = read_json_object(resolve(manifest))
        entries = content.get('snapshots', [])
        if not isinstance(entries, list) or not all(isinstance(item, dict) for item in entries):
            raise ValueError('Expected historical snapshot objects.')
        paths.extend(data_dir / item['path'] for item in entries)
    signature = tuple((str(p.resolve()), p.stat().st_mtime_ns, p.stat().st_size,
                       p.stat().st_ino, p.stat().st_ctime_ns) for p in dict.fromkeys(paths))
    engine = _load(str(path.resolve()), prediction_date, signature)
    return engine, {'status': 'available', 'source_type': 'audited_archive_proxy_aft',
        'model_version': engine.model_id, 'label': 'Two-stage research pipeline connected',
        'artifact_id': hashlib.sha256(repr((prediction_date, signature)).encode()).hexdigest(),
        'ranking_mode': 'survival_cuisine_gap', 'horizon_years': 3,
        'assessment_type': 'Experimental archive-proxy / cuisine-gap ranking',
        'local_research_only': True, 'verified_business_survival': False,
        'price_affects_cuisine_gap': False,
        'limitations': ['Archive disappearance is not independently verified permanent closure.',
                       'Assessment geography was previously examined; reported concordance is unchanged.',
                       'Properties inherit tract-level context, not verified storefront survival.']}


def rank(locations, predictions, status, cuisine, gap_path, general_gap_path=None, reference_tracts=None):
    import h3
    import pandas as pd
    from survival_inference import CUISINE_LABELS, _gap_table, gap_revision
    label = CUISINE_LABELS.get(cuisine, cuisine.replace('_', ' ').title())
    path = Path(gap_path)
    table = _gap_table(str(path.resolve()), gap_revision(path))
    if not any(key[1] == label for key in table):
        if general_gap_path is None:
            status.update(ranking_mode='unavailable', ranking_message='No cuisine-gap surface for this category.')
            return [], status
        path = Path(general_gap_path)
        table = _gap_table(str(path.resolve()), gap_revision(path))
        label = 'All cuisines'
        status.update(cuisine_scope='general_restaurant_density',
                      cuisine_scope_reason='No selected cuisine or no dedicated supported surface; no cuisine was fabricated.')
    else:
        status['cuisine_scope'] = 'selected_cuisine_density'
    footprint = {cell for cell, _ in table}
    if general_gap_path is not None:
        general = Path(general_gap_path)
        footprint.update(cell for cell, _ in _gap_table(str(general.resolve()), gap_revision(general)))
    from component_backfill import borrow_component, numeric
    metadata = {str(row['geoid']): row for row in (reference_tracts or locations)}
    observed = {str(key): value for key, value in predictions.items()
                if value.get('status') == 'available' and numeric(value.get('probability'))
                and 0 <= value['probability'] <= 1 and not value.get('is_imputed')}
    eligible = [row for row in locations if str(row['geoid']) in observed]
    percentiles = pd.Series([observed[str(row['geoid'])]['probability'] for row in eligible]).rank(pct=True)
    percentile_lookup = {str(row['geoid']): float(value) for row, value in zip(eligible, percentiles)}
    reference_values = sorted(observed[str(row['geoid'])]['probability'] for row in eligible)
    if not reference_values:
        reference_values = sorted(value['probability'] for value in observed.values())
    survival_references = [{**metadata[geoid], 'value': prediction['probability']}
                           for geoid, prediction in observed.items() if geoid in metadata]
    def cell_for(row):
        try:
            return h3.latlng_to_cell(float(row.get('latitude', row.get('centroid_latitude'))),
                                    float(row.get('longitude', row.get('centroid_longitude'))), 9)
        except (ValueError, TypeError, OverflowError):
            return None
    target_cells = {str(row['geoid']): cell_for(row) for row in locations}
    gap_references = []
    if any(cell not in footprint for cell in target_cells.values()):
        for geoid, row in metadata.items():
            cell = cell_for(row)
            if cell in footprint:
                gap_references.append({**row, 'value': table.get((cell, label), 0.), 'reference_id': cell})
    ranked = []
    missing_gap = missing_history = borrowed_gap = borrowed_history = 0
    for row in locations:
        geoid = str(row['geoid'])
        target = {**metadata.get(geoid, {}), **row}
        prediction = observed.get(geoid)
        if prediction is None:
            source = borrow_component(target, survival_references)
            if source is None or not reference_values:
                missing_history += 1
                continue
            prediction = {'status': 'available', 'probability': source['value'], 'is_imputed': True,
                          'horizon_years': 3, 'model_version': status['model_version'],
                          'target': 'archive_persistence_proxy', 'verified_business_survival': False,
                          'assessment_type': 'Borrowed archive-proxy component estimate',
                          'feature_coverage': 0., 'features': {}, 'provenance': [], 'reference_evidence': source}
        cell = target_cells[geoid]
        gap_evidence = None
        if cell in footprint:
            gap = table.get((cell, label), 0.)
        else:
            gap_evidence = borrow_component(target, gap_references)
            if gap_evidence is None:
                missing_gap += 1
                continue
            gap_evidence.update(cuisine=label, component='cuisine_gap')
            gap = gap_evidence['value']
            borrowed_gap += 1
        probability = prediction['probability']
        percentile = percentile_lookup.get(geoid)
        if percentile is None:
            percentile = (bisect_left(reference_values, probability) + bisect_right(reference_values, probability)) / (2 * len(reference_values))
        row['screening_opportunity'] = row['opportunity']
        row['survival'] = prediction
        row['opportunity'] = round(100 * (.6 * percentile + .4 * gap), 2)
        row['model_version'] = status['model_version']
        row['ranking_components'] = {'survival_percentile': percentile,
            'cuisine_gap': gap, 'weights': {'survival': .6, 'cuisine_gap': .4},
            'h3_resolution': 9, 'cuisine': label, 'target': 'archive_persistence_proxy',
            'guest_price_used': False, 'requested_cuisine': cuisine,
            'cuisine_scope': status['cuisine_scope']}
        if gap_evidence is not None:
            row['ranking_components']['gap_reference_evidence'] = gap_evidence
        if prediction.get('is_imputed'):
            row['ranking_components']['survival_reference_evidence'] = prediction['reference_evidence']
        estimated = bool(gap_evidence or prediction.get('is_imputed'))
        row['has_estimated_components'] = estimated
        row['ranking_components']['has_estimated_components'] = estimated
        row['assessment_policy']['screening_recommendation_eligible'] = row['assessment_policy']['recommendation_eligible']
        row['assessment_policy']['recommendation_eligible'] = True
        row['assessment_policy']['ranking_basis'] = 'Audited archive proxy and original cuisine gap'
        row['recommendation'] = ('60/40 score includes clearly labeled broader-area component estimates; verify local evidence.'
                                 if estimated else 'Compare the archive-proxy percentile and cuisine gap; review property suitability.')
        ranked.append(row)
        borrowed_history += int(bool(prediction.get('is_imputed')))
    status.update(ranking_mode='survival_cuisine_gap', ranking_weights={'survival': .6, 'cuisine_gap': .4},
        ranking_method='60% Archive-Proxy Percentile + 40% H3 Cuisine Gap',
        ranking_scope='Eligible tract screening points in the selected geography; properties inherit tract scores',
        eligible_tracts=len(ranked), excluded_tracts=len(locations) - len(ranked),
        missing_historical_tracts=missing_history, missing_gap_tracts=missing_gap,
        borrowed_historical_tracts=borrowed_history, borrowed_gap_tracts=borrowed_gap,
        percentile_reference_tracts=len(eligible), backfill_uses_observed_references_only=True)
    return sorted(ranked, key=lambda row: (-row['opportunity'], row['geoid'])), status
