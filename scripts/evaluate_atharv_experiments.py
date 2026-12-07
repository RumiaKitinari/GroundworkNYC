"""Reproduce supplied native models and evaluate reduced selection inside NTA folds.

Writes a new private output directory; never changes the active configuration or
the supplied models/data. No pickle is read or written. All outcomes are archive
proxies and the source covariates retain their original temporal limitations.
"""
import argparse
import hashlib
import importlib.util
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'demo'))


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def author_training(root):
    """Load the reviewed source under isolated names, restoring shared modules."""
    saved = {name: sys.modules.get(name) for name in ('features', 'paths')}
    previous = os.environ.get('CAPSTONE_ROOT')
    os.environ['CAPSTONE_ROOT'] = str(root / 'experiments/balance_2026-11-29')
    try:
        for name in ('features', 'paths', 'train_survival'):
            spec = importlib.util.spec_from_file_location('_atharv_' + name, root / 'codes' / (name + '.py'))
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            if name in saved:
                sys.modules[name] = module
        return module
    finally:
        for name, value in saved.items():
            if value is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = value
        if previous is None:
            os.environ.pop('CAPSTONE_ROOT', None)
        else:
            os.environ['CAPSTONE_ROOT'] = previous


def parity(bundle_path, experiment):
    import numpy as np
    import pandas as pd
    from atharv_model import state

    engine, status = state(bundle_path)
    listings = pd.read_csv(experiment / 'data/synthetic_properties.csv')
    actual = engine.predict_listings(listings)
    expected = pd.read_csv(experiment / 'runs' / engine.bundle['candidate'] / 'listings_ranked.csv')
    joined = actual[['property_id', 'survival_3yr']].merge(expected[['property_id', 'survival_3yr']],
               on='property_id', validate='one_to_one', suffixes=('_actual', '_expected'))
    delta = np.abs(np.round(joined.survival_3yr_actual * 100, 2) - joined.survival_3yr_expected)
    same_order = actual.property_id.tolist() == expected.property_id.tolist()
    result = {'model_version': status['model_version'], 'candidate': engine.bundle['candidate'],
              'native_features': len(engine.columns), 'matched_listings': len(joined),
              'maximum_export_difference': float(delta.max()), 'exact_rank_order': same_order,
              'passed': len(joined) == len(expected) == len(listings) and same_order and float(delta.max()) < 1e-8}
    if not result['passed']:
        raise ValueError(f'Author parity failed: {result}')
    # Baseline also includes a tract-reference export.
    tract_path = experiment / 'runs' / engine.bundle['candidate'] / 'tract_survival_scores.csv'
    if tract_path.exists():
        reference = pd.read_csv(tract_path, dtype={'geoid': str})
        predicted = engine.probabilities(engine.frame)
        joined = pd.DataFrame({'geoid': engine.frame.index.astype(str), 'actual': predicted}).merge(reference, on='geoid', validate='one_to_one')
        maximum = float(np.abs(joined.actual - joined.survival_3yr).max())
        result['tract_reference_rows'] = len(joined)
        result['tract_maximum_difference'] = maximum
        if len(joined) != len(reference):
            raise ValueError('Author tract identities differ')
        if maximum > 1e-7:
            # The shipped tract exporter uses single-format coercion, silently
            # discarding valid timestamp-formatted close dates. Its listing
            # exporter handles them. Reproduce that exact discrepancy before
            # accepting the corrected, explicit mixed-date interpretation.
            from atharv_features import CompetitionIndex
            life = pd.read_csv(engine.paths['lifespans'], low_memory=False)
            legacy_close = pd.to_datetime(life.close_date, errors='coerce')
            fixed_close = pd.to_datetime(life.close_date, format='mixed', errors='coerce')
            recovered = int((legacy_close.isna() & fixed_close.notna()).sum())
            life = life.assign(open_date=pd.to_datetime(life.open_date, errors='coerce'), close_date=legacy_close)
            competition = CompetitionIndex(life, engine.snapshot)
            legacy_frame = engine.frame.copy()
            legacy_frame['competitors_400m_at_open'] = [competition.count(lat, lon, engine.snapshot)
                        for lat, lon in zip(engine.master.centroid_latitude, engine.master.centroid_longitude)]
            legacy = pd.DataFrame({'geoid': legacy_frame.index.astype(str), 'legacy': engine.probabilities(legacy_frame)}).merge(reference, on='geoid', validate='one_to_one')
            legacy_delta = float(np.abs(legacy.legacy - legacy.survival_3yr).max())
            if not recovered or legacy_delta > 1e-7:
                raise ValueError('Unexplained author tract-reference discrepancy')
            result['tract_export_reconciliation'] = {
                'legacy_export_reproduced_maximum_difference': legacy_delta,
                'valid_closure_dates_silently_discarded_by_legacy_coercion': recovered,
                'corrected_tract_scores': int((np.abs(joined.actual - joined.survival_3yr) > 1e-7).sum()),
                'rule': 'Explicit mixed-format date parsing, consistent with the supplied listing inference.',
                'original_model_and_inputs_unchanged': True}
    return result


def nested(root, output):
    import numpy as np
    import pandas as pd
    import xgboost as xgb
    from sklearn.model_selection import GroupKFold

    sys.path.insert(0, str(ROOT / 'codes'))
    from survival_metrics import (
        evaluate_predictions,
        fit_constant_aft,
        paired_concordance_delta,
    )

    author = author_training(root)
    folder = root / 'experiments/balance_2026-11-29'
    master = pd.read_csv(folder / 'data/master_tract_features.csv', low_memory=False)
    life = pd.read_csv(folder / 'outputs/restaurant_lifespans.csv', low_memory=False)
    rows, _ = author.build_training_rows(life, author.build_tract_features(master), master)
    rows = rows.reset_index(drop=True)
    if rows.camis.duplicated().any():
        raise ValueError('Duplicate training identities')
    columns = author.model_columns(author.build_tract_features(master)) + ['is_chain', 'competitors_400m_at_open', 'open_year']
    controls = ['is_chain', 'open_year']
    lower, upper = rows.y_lower.to_numpy(float), rows.y_upper.to_numpy(float)
    groups = rows.nta_code.fillna('NA').astype(str).to_numpy()
    values = rows[columns].astype(float).replace([np.inf, -np.inf], np.nan).to_numpy()
    params = {**author.PARAMS, 'nthread': 2}
    def matrix(indices, selected, training=False):
        positions = [columns.index(name) for name in selected]
        weights = author.income_weights(rows.iloc[indices]) if training else None
        data = xgb.DMatrix(values[np.ix_(indices, positions)], weight=weights, feature_names=selected)
        data.set_float_info('label_lower_bound', lower[indices])
        data.set_float_info('label_upper_bound', upper[indices])
        return data
    predictions = {name: np.full(len(rows), np.nan) for name in ('full_baseline', 'nested_top5', 'constant')}
    details, fold_ids = [], np.full(len(rows), -1)
    for fold, (training, testing) in enumerate(GroupKFold(n_splits=5).split(values, groups=groups)):
        if set(groups[training]) & set(groups[testing]):
            raise ValueError('Outer NTA leakage')
        fold_ids[testing] = fold
        print(f'Outer fold {fold + 1}/5: training-only selection', flush=True)
        importance = {name: [] for name in columns if name not in controls}
        full_rounds = []
        inner_predictions = np.full(len(rows), np.nan)
        for inner, (tr_index, validation_index) in enumerate(GroupKFold(n_splits=3).split(training, groups=groups[training])):
            tr, validation = training[tr_index], training[validation_index]
            if set(groups[tr]) & set(groups[validation]):
                raise ValueError('Inner NTA leakage')
            data = matrix(validation, columns)
            model = xgb.train(params, matrix(tr, columns, True), author.MAX_ROUNDS,
                              evals=[(data, 'inner_validation')], early_stopping_rounds=author.EARLY_STOP,
                              verbose_eval=False)
            rounds = model.best_iteration + 1
            full_rounds.append(rounds)
            base = model.predict(data, iteration_range=(0, rounds))
            inner_predictions[validation] = base
            score = author.concordance(base, lower[validation], upper[validation])
            rng = np.random.default_rng(440 + fold * 10 + inner)
            for index, name in enumerate(columns):
                if name in controls:
                    continue
                shuffled = values[validation].copy()
                shuffled[:, index] = rng.permutation(shuffled[:, index])
                candidate = model.predict(xgb.DMatrix(shuffled, feature_names=columns), iteration_range=(0, rounds))
                importance[name].append(score - author.concordance(candidate, lower[validation], upper[validation]))
        order = sorted(importance, key=lambda name: (-np.mean(importance[name]), name))
        correlation = rows.iloc[training][order].astype(float).corr(method='spearman').abs()
        selected = []
        for name in order:
            if not any(correlation.loc[name, old] >= .8 for old in selected):
                selected.append(name)
            if len(selected) == 5:
                break
        selected += controls
        reduced_rounds = []
        for tr_index, validation_index in GroupKFold(n_splits=3).split(training, groups=groups[training]):
            tr, validation = training[tr_index], training[validation_index]
            model = xgb.train(params, matrix(tr, selected, True), author.MAX_ROUNDS,
                              evals=[(matrix(validation, selected), 'inner_validation')],
                              early_stopping_rounds=author.EARLY_STOP, verbose_eval=False)
            reduced_rounds.append(model.best_iteration + 1)
        for name, features, rounds in [('full_baseline', columns, int(np.median(full_rounds))),
                                       ('nested_top5', selected, int(np.median(reduced_rounds)))]:
            model = xgb.train(params, matrix(training, features, True), rounds)
            predictions[name][testing] = model.predict(matrix(testing, features))
        predictions['constant'][testing] = fit_constant_aft(lower[training], upper[training])
        detail = {'fold': fold, 'training_rows': len(training), 'testing_rows': len(testing),
                  'selected_features': selected, 'full_rounds': full_rounds, 'reduced_rounds': reduced_rounds,
                  'outer_groups_disjoint': True, 'selection_uses_outer_test_labels': False}
        details.append(detail)
        (output / 'nested_progress.json').write_text(json.dumps(details, indent=2))
        print(f'Fold {fold + 1} complete: {selected}', flush=True)
    if any(not np.isfinite(value).all() for value in predictions.values()):
        raise ValueError('Incomplete outer-fold predictions')
    pd.DataFrame({'camis': rows.camis, 'nta_code': groups, 'borough': rows.borough, 'fold': fold_ids,
                  'y_lower': lower, 'y_upper': upper, **predictions}).to_csv(output / 'nested_oof.csv', index=False)
    result = {'protocol': '5 outer NTA folds; feature selection and round selection within 3 inner NTA folds',
              'rows': len(rows), 'folds': details, 'overall': {}, 'by_borough': {},
              'selection_leak_in_supplied_reduced_metrics_corrected_for_this_algorithm_comparison': True,
              'globally_untouched_external_validation': False,
              'scope': 'Archive-proxy current-context algorithm comparison; not verified business survival or evidence that the supplied final fitted model has independent test performance.'}
    for name, prediction in predictions.items():
        result['overall'][name] = evaluate_predictions(prediction, lower, upper, groups)
        result['by_borough'][name] = {}
        for borough, indices in rows.groupby('borough').indices.items():
            result['by_borough'][name][borough] = evaluate_predictions(prediction[indices], lower[indices], upper[indices])
    result['paired_top5_minus_full'] = paired_concordance_delta(predictions['full_baseline'], predictions['nested_top5'], lower, upper, groups)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--handoff', type=Path, required=True, help='Extracted survival_experiments directory')
    parser.add_argument('--configs', type=Path, required=True, help='Directory with checked candidate bundles')
    parser.add_argument('--output', type=Path, required=True, help='New private results directory')
    parser.add_argument('--nested', action='store_true')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    started = time.monotonic()
    results = {'schema': 'atharv-handoff-validation-v1', 'parity': [], 'scientific_production_approved': False}
    for name in ('baseline', 'reduced_k5', 'reduced_k8'):
        result = parity(args.configs / (name + '_bundle.json'), args.handoff / 'experiments/balance_2026-11-29')
        results['parity'].append(result)
        print(json.dumps(result), flush=True)
    if args.nested:
        results['nested_evaluation'] = nested(args.handoff, args.output)
    results['seconds'] = round(time.monotonic() - started, 3)
    results['native_parity_gate'] = 'passed'
    (args.output / 'validation.json').write_text(json.dumps(results, indent=2, allow_nan=False) + '\n')
    print('Validation complete:', args.output, flush=True)


if __name__ == '__main__':
    main()
