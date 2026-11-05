"""Connect existing audited research artifacts locally without retraining them."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path

from research_pipeline import ROOT, ResearchAFT, digest
from survival_inference import DEFAULT_CONFIG, DEFAULT_MANIFESTS, _gap_table


def general_gap(source, output):
    import pandas as pd
    from make_heatmaps import spread, LOCAL_RING1_WEIGHT, AREA_RINGS, DEMAND_PERCENTILE
    rows = pd.read_csv(source, usecols=['hex', 'count'])
    counts = rows.groupby('hex')['count'].sum().to_frame('All cuisines')
    universe = sorted(counts.index)
    counts = counts[counts['All cuisines'] > 0]
    local = spread(counts, {0: 1., 1: LOCAL_RING1_WEIGHT}, universe) / (1 + 6 * LOCAL_RING1_WEIGHT)
    area = spread(counts, {k: 1. for k in AREA_RINGS}, universe) / sum(6 * k for k in AREA_RINGS)
    cap = area.where(area > 0).quantile(DEMAND_PERCENTILE / 100)
    demand = (area / cap).clip(0, 1).fillna(0)
    gap = (demand * (1 - (local / area.where(area > 0)).fillna(1)).clip(0, 1)).clip(0, 1)
    pd.DataFrame({'hex': universe, 'cuisine': 'All cuisines',
                  'gap_score': gap['All cuisines'].round(3).to_numpy()}).to_csv(output, index=False)


def connect(assessment, gaps, output, config):
    assessment, gaps, output, config = map(Path, (assessment, gaps, output, config))
    if output.exists() or config.exists():
        raise FileExistsError('Preserve existing bundle/config; select a new output and review before replacement')
    paths = {'model': assessment / 'dated_core_complete.json',
             'model_metadata': assessment / 'dated_core_complete_meta.json',
             'assessment_validation': assessment / 'validation.json',
             'assessment_lock': assessment / 'assessment_lock.json',
             'assessment_metrics': assessment / 'primary_metrics.json', 'cuisine_scores': gaps}
    table = _gap_table(str(gaps.resolve()), (gaps.stat().st_mtime_ns, gaps.stat().st_size))
    if not table:
        raise ValueError('Cuisine-gap table is empty')
    output.parent.mkdir(parents=True, exist_ok=True)
    generic = output.parent / 'general_restaurant_gap.csv'
    general_gap(gaps, generic)
    paths['general_cuisine_scores'] = generic
    def relative(path):
        return str(path.resolve().relative_to(ROOT))
    payload = {'schema': 'local-archive-proxy-two-stage-v1', 'local_research_only': True,
        'verified_business_survival': False, 'production_allowed': False,
        'connected_at': datetime.now(timezone.utc).isoformat(),
        'ranking_weights': {'survival': .6, 'cuisine_gap': .4},
        'snapshots': [relative(p) for p in DEFAULT_MANIFESTS],
        'sources': {name: {'path': relative(path), 'sha256': digest(path)} for name, path in paths.items()},
        'assessment': next(item for item in json.loads(paths['assessment_metrics'].read_text())
                           if item['model'] == 'dated_core_complete'),
        'note': 'Local prototype integration only; original research approval flags remain unchanged.'}
    # Validate a staged bundle before publishing the runtime pointer.
    staged = output.with_suffix('.staged.json')
    staged.write_text(json.dumps(payload, indent=2) + '\n')
    try:
        from datetime import date
        ResearchAFT(staged, date.today().isoformat())
        staged.replace(output)
        config.parent.mkdir(parents=True, exist_ok=True)
        temporary = config.with_suffix('.tmp')
        temporary.write_text(json.dumps({'research_bundle': relative(output), 'cuisine_scores': relative(gaps)}, indent=2) + '\n')
        temporary.replace(config)
    finally:
        staged.unlink(missing_ok=True)
    return {'status': 'connected_local_research', 'config': str(config), 'bundle': str(output),
            'cuisine_rows': len(table), 'model_retrained': False, 'verified_business_survival': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assessment-run', type=Path, required=True)
    parser.add_argument('--cuisine-scores', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--config', type=Path, default=DEFAULT_CONFIG)
    args = parser.parse_args()
    print(json.dumps(connect(args.assessment_run, args.cuisine_scores, args.output, args.config), indent=2))
