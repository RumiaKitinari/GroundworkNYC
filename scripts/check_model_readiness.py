"""Run the fixed-weight model acceptance gate without training or changing data."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'demo'))


def run(verify=False,require_atharv=False):
    test_result=None
    if verify:
        command=[sys.executable,'-m','pytest','-q','demo/test_model_base_cases.py',
                 'demo/test_evidence_policy.py','demo/test_scoring.py',
                 'demo/test_packaged_research_pipeline.py','demo/test_research_pipeline.py',
                 'demo/test_atharv_model.py','--disable-warnings']
        result=subprocess.run(command,cwd=ROOT,capture_output=True,text=True)
        test_result={'passed':result.returncode==0,'summary':result.stdout.strip().splitlines()[-1] if result.stdout.strip() else result.stderr[-500:]}
    import app as module
    from werkzeug.datastructures import MultiDict
    implementation_files=['app.py','scoring.py','evidence_policy.py','model_reliability.py',
                          'component_backfill.py','model_assessment.py','research_pipeline.py','survival_inference.py',
                          'atharv_model.py','atharv_features.py']
    implementation_digest=hashlib.sha256(b''.join((ROOT/'demo'/name).read_bytes() for name in implementation_files)).hexdigest()
    try:
        if not (ROOT/'.git').exists():
            raise FileNotFoundError('Source ZIP without Git metadata')
        commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,stderr=subprocess.DEVNULL).strip()
        modified=subprocess.run(['git','diff','--quiet'],cwd=ROOT,stderr=subprocess.DEVNULL,check=False).returncode!=0
    except (OSError,subprocess.CalledProcessError):
        commit,modified=None,None  # GitHub source ZIPs have no .git directory.
    report={'checked_at':datetime.now(timezone.utc).isoformat(),
            'base_commit':commit,
            'working_tree_modified':modified,
            'implementation_sha256':implementation_digest,
            'weights':{'survival':.6,'cuisine_gap':.4},'acceptance_tests':test_result,'probes':[]}
    client=module.app.test_client()
    readiness=client.get('/api/models/readiness')
    report['runtime']=readiness.get_json()
    report['atharv_implementation_required']=require_atharv
    report['required_implementation_present']=(not require_atharv or
        report['runtime'].get('model_source_type')=='atharv_archive_proxy_aft')
    if require_atharv:
        approval_path=ROOT/'docs/MODEL_APPROVAL_2026-12-07.json'
        try:
            approval=json.loads(approval_path.read_text())
            engine,_=module.model_state(module.app.config['SURVIVAL_CONFIG'])
            active_config=Path(module.app.config['SURVIVAL_CONFIG'])
            identity={
                'technical_release_approved':approval.get('final_capstone_technical_release_approved') is True,
                'model_version':report['runtime'].get('model_version')==approval.get('model_version'),
                'model_sources':getattr(engine,'bundle',{}).get('sources')==approval.get('model_sources'),
                'implementation':implementation_digest==approval.get('implementation_sha256'),
                'active_config':hashlib.sha256(active_config.read_bytes()).hexdigest()==approval.get('active_config_sha256'),
                'live_data_release':report['runtime'].get('data_release')==approval.get('live_context',{}).get('data_release'),
                'live_master':hashlib.sha256((module.integrated_directory()/'master_tract_features.csv').read_bytes()).hexdigest()==approval.get('live_context',{}).get('master_feature_matrix_sha256'),
            }
        except (OSError,ValueError,TypeError):
            identity={'approval_record_available':False}
        report['approved_release_identity']=identity
        report['required_implementation_present'] &= all(identity.values())
    if readiness.status_code!=200:
        report['gate']='failed';return report
    package=module.integrated_package()
    def probe(name,payload,expected):
        response=client.post('/api/model/assess',json=payload)
        data=response.get_json()
        weights_ok=all(row.get('ranking_components',{}).get('weights')==report['weights']
                       for row in data.get('locations',[]))
        report['probes'].append({'case':name,'http_status':response.status_code,
                                 'decision_status':data.get('decision_status'),
                                 'coverage':data.get('coverage'),'fixed_weights_preserved':weights_ok,
                                 'passed':response.status_code in expected and weights_ok})
    probe('common_cuisine',{'borough':'Queens','cuisine':'korean'},{200})
    probe('unclassified_cuisine_uses_disclosed_general_density',{'borough':'Queens','cuisine':'haitian'},{200})
    probe('rare_cuisine',{'borough':'Queens','cuisine':'portuguese'},{200})
    empty=next((row['geoid'] for row in package['tracts']
                if not package['screening_model'].local.get(row['geoid'])),None)
    if empty:probe('no_local_restaurant_records',{'geoid':empty,'cuisine':'korean'},{200})
    inputs=module.dashboard_inputs(MultiDict({'cuisine':'korean'}))
    ranked,_,_=module.rank_locations(inputs,package)
    estimated=next((row for row in ranked if row.get('has_estimated_components')),None)
    if estimated:probe('source_backed_missing_component_estimate',{'geoid':estimated['id'],'cuisine':'korean'},{200})
    report['actual_estimated_tracts']=sum(row.get('has_estimated_components',False) for row in ranked)
    probe('ambiguous_neighborhood',{'area':'Astoria','cuisine':'korean'},{409})
    probe('unknown_area',{'area':'Example unsupported place XYZ','cuisine':'korean'},{404})
    probe('nonfinite_guest_spend',{'borough':'Queens','average_check':'nan'},{400})
    with tempfile.TemporaryDirectory() as temporary:
        with patch.dict(module.app.config,SURVIVAL_CONFIG=str(Path(temporary)/'absent.json')):
            probe('missing_artifact_never_changes_the_60_40_rule',{'borough':'Queens','cuisine':'korean'},{503})
    report['gate']='passed' if (report['required_implementation_present']
                         and report['runtime'].get('operational_score_available')
                         and all(probe['passed'] for probe in report['probes'])
                         and (not verify or test_result['passed'])) else 'failed'
    report['validated_business_survival_model']=False
    report['scope']='Operational base-case handling and fixed 60/40 calculations; not a claim of calibrated business-outcome accuracy.'
    return report


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify',action='store_true',help='Run the acceptance suite before runtime probes')
    parser.add_argument('--require-atharv',action='store_true',help='Fail unless the actual supplied Atharv native implementation is connected')
    parser.add_argument('--output',type=Path,help='Write aggregate results to this file')
    args=parser.parse_args()
    report=run(args.verify,args.require_atharv)
    text=json.dumps(report,indent=2,allow_nan=False)+'\n'
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(text)
    print(text)
    raise SystemExit(0 if report['gate']=='passed' else 1)
