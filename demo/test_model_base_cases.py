"""Behavioral acceptance cases for missing data and the fixed 60/40 model."""
from collections import Counter
from copy import deepcopy
import csv
from datetime import date, timedelta
import json
from pathlib import Path

import h3
import pytest
from werkzeug.datastructures import MultiDict

import app as module
from component_backfill import borrow_component
from evidence_policy import cuisine_support
from model_assessment import assess, AssessmentInputError
from model_reliability import restaurant_inventory, valid_master_rows, nonnegative
from research_pipeline import rank
from scoring import CUISINES, Concept, ScreeningModel
from test_scoring import tract, restaurants, WEIGHTS


@pytest.mark.parametrize('value',[True,False,None,'',float('nan'),float('inf'),-1,{},[]])
def test_invalid_feature_values_stay_missing(value):
    assert nonnegative(value) is None


def test_source_column_absent_from_first_row_is_still_available_for_other_areas():
    model=ScreeningModel([{'geoid':'a'},tract('b')],[])
    assert model.percentile(tract('b'),'population_density_per_sq_mile')[1] == 1
    assert model.percentile({'geoid':'a'},'population_density_per_sq_mile')[1] == 0


@pytest.mark.parametrize('cuisine',list(CUISINES))
def test_every_supported_cuisine_handles_empty_sparse_and_unlabelled_inventory(cuisine):
    row=tract()
    for records in [[],restaurants('a','',1),restaurants('a','Other',20),restaurants('a','Italian',2)]:
        result=ScreeningModel([row],records).evaluate(row,Concept(cuisine=cuisine),WEIGHTS,'restaurant')
        assert 0<=result['opportunity']<=100
        assert 0<=result['confidence_score']<=100
        assert not result['concept_evidence']['support']['demand_verified']
        assert result['concept_evidence']['visit_forecast'] is None


def test_unknown_labels_widen_bounds_without_fabricating_absent_competitors():
    supported=cuisine_support('italian',('Italian',),Counter(Italian=2,American=8),Counter(),Counter(Italian=10,American=90))
    unknown=cuisine_support('italian',('Italian',),Counter(Italian=2,American=8,unknown=10),Counter(),Counter(Italian=10,American=90))
    assert supported['label_uncertainty_bounds']['lower']==supported['label_uncertainty_bounds']['upper']==.2
    assert unknown['label_uncertainty_bounds']['lower']==.1
    assert unknown['label_uncertainty_bounds']['upper']==.6
    assert unknown['score_evidence_cap']<supported['score_evidence_cap']
    assert not unknown['label_uncertainty_bounds']['population_confidence_interval']


def test_restaurant_latest_status_conflicts_unknown_labels_and_future_dates():
    lookup={'a':tract()}
    base={'camis':'one','geoid':'a','active_establishment':'true','cuisine_description':' italian '}
    future=(date.today()+timedelta(days=3)).isoformat()
    rows=[{**base,'inspection_date':'2025-01-01'},
          {**base,'inspection_date':'2025-02-01','active_establishment':'false'},
          {**base,'camis':'two','inspection_date':future},
          {**base,'camis':'three','inspection_date':'bad-date'},
          {**base,'camis':'four','cuisine_description':'OTHER'},
          {**base,'camis':'conflict'}, {**base,'camis':'conflict','cuisine_description':'Korean'},
          {**base,'camis':''}]
    result,issues=restaurant_inventory(rows,lookup,{'Italian','Korean'})
    assert [(row['camis'],row['cuisine_description']) for row in result]==[('four','unknown')]
    for code in ['future_restaurant_date','invalid_restaurant_date','conflicting_restaurant_identity','missing_restaurant_identity']:
        assert issues[code]==1
    again,_=restaurant_inventory(list(reversed(rows)),lookup,{'Italian','Korean'})
    assert {(r['camis'],r['cuisine_description']) for r in result}=={(r['camis'],r['cuisine_description']) for r in again}


def test_master_duplicates_and_invalid_coordinates_are_quarantined():
    row={'geoid':'36081000100','centroid_latitude':'40.74','centroid_longitude':'-73.9'}
    valid,issues=valid_master_rows([row,row,{**row,'geoid':'36081000200','centroid_latitude':'nan'},
                                   {**row,'geoid':'36081000300'},{**row,'geoid':'36081000300','centroid_latitude':'40.75'},
                                   {**row,'geoid':'abc'}])
    assert valid==[row]
    assert issues=={'duplicate_tract_rows':1,'invalid_tract_coordinates':1,'conflicting_tract_identity':2,'invalid_tract_identifier':1}


def reference(id,value,nta='n',borough='Queens',lat=40.74,lon=-73.9,**kwargs):
    return dict(geoid=id,value=value,nta_code=nta,borough=borough,latitude=lat,longitude=lon,**kwargs)


def test_backfill_prefers_narrow_relevant_scope_and_never_reuses_imputed_values():
    target=reference('target',0)
    nearby=[reference(str(i),v) for i,v in enumerate([.2,.4,.8])]
    far=[reference('far'+str(i),.99,nta='other',borough='Bronx') for i in range(10)]
    source=borrow_component(target,[*nearby,*far,reference('fake',.99,is_imputed=True)])
    assert source['scope']=='neighborhood' and source['value']==.4
    assert source['reference_count']==3 and 'fake' not in source['reference_ids']
    assert not source['target_observation_available']
    borough=borrow_component({**target,'nta_code':'missing'},nearby)
    assert borough['scope']=='borough'
    city=borrow_component({**target,'borough':'Manhattan','nta_code':'missing'},nearby[:1])
    assert city['scope']=='city' and city['small_sample'] and city['value']==.2
    assert city['confidence_interval'] is None
    assert borrow_component(target,[]) is None


def test_duplicate_or_invalid_references_do_not_inflate_sample_size():
    row=reference('a',.2,reference_id='cell')
    result=borrow_component(reference('target',0),[row,row,reference('bad',float('nan')),reference('high',2)])
    assert result['reference_count']==1 and result['value']==.2


@pytest.fixture
def ranking_fixture(tmp_path):
    coordinates=[(40.74,-73.9),(40.75,-73.9),(40.76,-73.9),(40.77,-73.9)]
    metadata=[reference(str(i),0,lat=lat,lon=lon) for i,(lat,lon) in enumerate(coordinates)]
    rows=[dict(row,id=row['geoid'],opportunity=50,assessment_policy={'recommendation_eligible':True}) for row in metadata]
    path=tmp_path/'gap.csv'
    with path.open('w',newline='') as handle:
        writer=csv.DictWriter(handle,fieldnames=['hex','cuisine','gap_score']);writer.writeheader()
        for (lat,lon),value in zip(coordinates,[.2,.4,.6]):
            writer.writerow({'hex':h3.latlng_to_cell(lat,lon,9),'cuisine':'Korean','gap_score':value})
    predictions={str(i):{'status':'available','probability':value,'feature_coverage':1} for i,value in enumerate([.2,.5,.8])}
    status={'model_version':'test-only','ranking_mode':'survival_cuisine_gap'}
    return rows,path,predictions,status,metadata


def test_borrowed_components_keep_exact_60_40_and_do_not_change_supported_scores(ranking_fixture):
    rows,path,predictions,status,metadata=ranking_fixture
    baseline,_=rank(deepcopy(rows[:3]),predictions,dict(status),'korean',path,reference_tracts=metadata)
    result,state=rank(deepcopy(rows),predictions,dict(status),'korean',path,reference_tracts=metadata)
    prior={r['id']:r['opportunity'] for r in baseline}
    assert {r['id']:r['opportunity'] for r in result if r['id'] in prior}==prior
    estimated=next(r for r in result if r['id']=='3')
    assert estimated['survival']['is_imputed']
    assert estimated['ranking_components']['gap_reference_evidence']['reference_count']==3
    assert state['borrowed_historical_tracts']==state['borrowed_gap_tracts']==1
    for row in result:
        component=row['ranking_components']
        assert component['weights']=={'survival':.6,'cuisine_gap':.4}
        assert row['opportunity']==round(100*(.6*component['survival_percentile']+.4*component['cuisine_gap']),2)
    assert state['backfill_uses_observed_references_only']


def test_no_component_references_never_produce_an_arbitrary_neutral_prediction(ranking_fixture):
    rows,path,_,status,metadata=ranking_fixture
    result,state=rank(deepcopy(rows),{},dict(status),'korean',path,reference_tracts=metadata)
    assert result==[] and state['missing_historical_tracts']==4


def test_partial_package_still_loads_but_empty_master_has_a_structured_result(tmp_path,monkeypatch):
    monkeypatch.setenv('GROUNDWORK_DATA_DIR',str(tmp_path))
    master=tmp_path/'master_tract_features.csv'
    columns=['geoid','eligible_for_location_screening','centroid_latitude','centroid_longitude','borough']
    with master.open('w',newline='') as handle:
        writer=csv.DictWriter(handle,fieldnames=columns);writer.writeheader()
        writer.writerow(dict(geoid='36081000100',eligible_for_location_screening='true',centroid_latitude='40.74',centroid_longitude='-73.9',borough='Queens'))
    package=module.integrated_package()
    assert len(package['tracts'])==1
    assert package['source_availability']['entities/current_restaurants.csv']=='unavailable'
    master.write_text(','.join(columns)+'\n')
    response=module.app.test_client().get('/api/dashboard')
    assert response.status_code==503
    assert response.json['decision_status']=='no_eligible_tracts' and response.json['locations']==[]


@pytest.fixture
def assessment_fixture(tmp_path):
    metadata=[dict(geoid='36081000100',nta_code='q1',nta_name='Astoria Central',borough='Queens'),
              dict(geoid='36081000200',nta_code='q2',nta_name='Astoria North',borough='Queens')]
    package={'tracts':metadata,'directory':tmp_path,'data_release':'test-only','release_id':'test-v1'}
    rows=[dict(id=row['geoid'],opportunity=70,borough='Queens',model_assessment={'reasons':[]}) for row in metadata]
    def ranker(*args,**kwargs):
        return rows,{'ranking_mode':'survival_cuisine_gap','ranking_weights':{'survival':.6,'cuisine_gap':.4}},{}
    return package,ranker


@pytest.mark.parametrize('payload,code',[
    (None,'unsupported_inputs'),({},'location_required'),({'area':'   '},'location_required'),
    ({'area':[]},'invalid_input_type'),({'area':True},'invalid_input_type'),
    ({'area':'Astoria','required_kitchen':'certified'},'unsupported_inputs'),
    ({'area':'Astoria','average_check':True},'invalid_input_type'),
    ({'area':'Astoria','average_check':'nan'},'invalid_concept'),
    ({'area':'Astoria','cuisine':'not-a-category'},'invalid_concept'),
    ({'geoid':'invalid'},'invalid_tract'),({'geoid':'36081009999'},'unknown_area'),
    ({'area':'Neverland'},'unknown_area'),({'area':'Astoria'},'ambiguous_area'),
    ({'area':'Astoria','geoid':'36081000100'},'conflicting_location_inputs'),
    ({'area':'Queens','borough':'Bronx'},'conflicting_location_inputs'),
    ({'latitude':float('nan'),'longitude':-73.9},'invalid_coordinates'),
    ({'latitude':40.74},'invalid_coordinates'),({'latitude':0,'longitude':0},'outside_supported_geography'),
    ({'latitude':40.74,'longitude':-73.9},'geography_unavailable'),
])
def test_ambiguous_invalid_and_unsupported_inputs_receive_actionable_outputs(payload,code,assessment_fixture):
    package,ranker=assessment_fixture
    with pytest.raises(AssessmentInputError) as error:
        assess(payload,lambda:package,module.dashboard_inputs,ranker)
    assert error.value.code==code
    if code=='ambiguous_area':assert len(error.value.choices)==2


def test_exact_place_keeps_scope_and_does_not_reassign_target_to_another_area(assessment_fixture):
    package,ranker=assessment_fixture
    result,status=assess({'area':'Astoria Central'},lambda:package,module.dashboard_inputs,ranker)
    assert status==200 and result['coverage']['requested_tracts']==1
    assert [r['id'] for r in result['locations']]==['36081000100']
    assert result['score']==70 and result['score_is_probability'] is False
    assert not result['broader_context']['used_in_target_score']
    assert not result['constraints_relaxed']


def test_location_with_no_model_components_returns_relevant_context_not_a_fake_score(assessment_fixture):
    package,ranker=assessment_fixture
    package['area_catalog']=[{'geoid':'36081000100','name':'Astoria Central','borough':'Queens'},
                             {'geoid':'36081009999','name':'Known Missing Area','borough':'Queens'}]
    result,status=assess({'geoid':'36081009999'},lambda:package,module.dashboard_inputs,ranker)
    assert status==200 and result['score'] is None
    assert result['decision_status']=='insufficient_evidence'
    assert result['broader_context']['scored_tracts']==2
    assert not result['broader_context']['target_score_imputed']
    assert result['next_actions']


def test_missing_target_gets_a_labeled_estimate_from_peer_components_with_fixed_weights(assessment_fixture):
    package,_=assessment_fixture
    package['area_catalog']=[{'geoid':'36081009999','name':'Known Missing Area','borough':'Queens'}]
    rows=[{'id':row['geoid'],'borough':'Queens','opportunity':70,
           'ranking_components':{'survival_percentile':.5,'cuisine_gap':.4},'model_assessment':{'reasons':[]}}
          for row in package['tracts']]
    def ranker(*args,**kwargs):
        return rows,{'ranking_mode':'survival_cuisine_gap','ranking_weights':{'survival':.6,'cuisine_gap':.4}},{}
    result,status=assess({'geoid':'36081009999'},lambda:package,module.dashboard_inputs,ranker)
    assert status==200 and result['decision_status']=='estimated_from_broader_evidence'
    assert result['score']==46.0 and result['target_estimate']['is_imputed']
    assert result['target_estimate']['ranking_weights']=={'survival':.6,'cuisine_gap':.4}
    assert result['broader_context']['target_score_imputed']
    assert result['target_estimate']['survival_percentile_reference']['small_sample']
    assert result['target_estimate']['survival_percentile_reference']['reference_count']==2
    assert not result['constraints_relaxed']


@pytest.mark.parametrize('payload',[None,[],{'area':True},{'area':{}},{'area':'Queens','required_kitchen':'commercial'}])
def test_http_invalid_payloads_are_handled_before_loading_private_data(payload,monkeypatch):
    def forbidden():
        raise AssertionError('Invalid inputs must be rejected before inference or data loading')
    monkeypatch.setattr(module,'integrated_package',forbidden)
    response=module.app.test_client().post('/api/model/assess',data=json.dumps(payload),content_type='application/json')
    assert response.status_code==400
    assert response.json['score'] is None and response.json['constraints_relaxed'] is False


def test_http_media_and_request_size_errors_are_explicit():
    client=module.app.test_client()
    assert client.post('/api/model/assess',data='hello').status_code==415
    assert client.post('/api/model/assess',json={'area':'a'*21000}).status_code==413


def test_missing_access_never_silently_changes_requested_ranking(assessment_fixture):
    package,ranker=assessment_fixture
    result,status=assess({'borough':'Queens','sort_by':'inverse_walkability'},lambda:package,module.dashboard_inputs,ranker)
    assert status==503 and result['decision_status']=='customer_access_unavailable'
    assert result['score'] is None and not result['constraints_relaxed']


def test_missing_coordinates_use_the_regional_pool_without_claiming_nearest_sites():
    target={'geoid':'target','nta_code':'n','borough':'Queens'}
    references=[reference(str(i),i/100) for i in range(41)]
    result=borrow_component(target,references)
    assert result['value']==.2 and result['reference_count']==41
    assert result['nearest_reference_miles'] is None
    assert result['reference_ids_truncated']
    assert 'proximity is unavailable' in result['method']


def test_readiness_does_not_confuse_an_available_artifact_with_usable_predictions(monkeypatch):
    from types import SimpleNamespace
    monkeypatch.setattr(module,'integrated_package',lambda:{'tracts':[], 'data_release':'test-only',
                       'screening_model':SimpleNamespace(inventory_issues={})})
    monkeypatch.setattr(module,'model_state',lambda *args:(None,{'status':'available','model_version':'test-only'}))
    monkeypatch.setattr(module,'rank_locations',lambda *args,**kwargs:([],{'ranking_mode':'survival_cuisine_gap'},{}))
    result=module.app.test_client().get('/api/models/readiness')
    assert result.status_code==200
    assert result.json['model_status']=='available'
    assert not result.json['operational_score_available'] and result.json['scorable_tracts']==0


@pytest.mark.parametrize('content',[None,[],4,'invalid'])
def test_malformed_config_objects_return_unavailable_instead_of_server_errors(tmp_path,monkeypatch,content):
    from survival_inference import model_state
    path=tmp_path/'config.json';path.write_text(json.dumps(content))
    engine,status=model_state(path)
    assert engine is None and status['status']=='invalid_artifact'
    monkeypatch.setitem(module.app.config,'SURVIVAL_CONFIG',str(path))
    response=module.app.test_client().get('/api/models/survival')
    assert response.status_code==200 and response.json['status']=='invalid_artifact'


@pytest.mark.parametrize('content',[None,[],4,{'sources':[],'snapshots':[]},
                                   {'sources':{'model':None},'snapshots':[]},
                                   {'sources':{},'snapshots':{}}])
def test_malformed_research_bundles_are_unavailable(tmp_path,content):
    from survival_inference import model_state
    bundle=tmp_path/'bundle.json';bundle.write_text(json.dumps(content))
    config=tmp_path/'config.json';config.write_text(json.dumps({'research_bundle':str(bundle)}))
    engine,status=model_state(config)
    assert engine is None and status['status']=='invalid_artifact'


@pytest.mark.parametrize('key',['concept_name','description','cuisine','profile','audience',
                               'daypart','service_style','dietary','price_tier','assessment_mode'])
def test_categorical_inputs_cannot_silently_become_defaults(key,monkeypatch):
    def forbidden():
        raise AssertionError('Bad categorical inputs must fail before data loading')
    monkeypatch.setattr(module,'integrated_package',forbidden)
    response=module.app.test_client().post('/api/model/assess',json={'area':'Queens',key:0})
    assert response.status_code==400 and response.json['decision_status']=='invalid_input_type'


def test_replaced_gap_artifact_invalidates_cache_even_with_preserved_size_and_mtime(ranking_fixture):
    import os
    rows,path,predictions,status,metadata=ranking_fixture
    before,_=rank(deepcopy(rows[:3]),predictions,dict(status),'korean',path,reference_tracts=metadata)
    previous=path.stat()
    replacement=path.with_suffix('.next')
    replacement.write_bytes(path.read_bytes().replace(b'0.2',b'0.9'))
    os.utime(replacement,ns=(previous.st_atime_ns,previous.st_mtime_ns))
    replacement.replace(path)
    assert path.stat().st_size==previous.st_size and path.stat().st_mtime_ns==previous.st_mtime_ns
    after,_=rank(deepcopy(rows[:3]),predictions,dict(status),'korean',path,reference_tracts=metadata)
    def component(result):
        return next(row['ranking_components']['cuisine_gap'] for row in result if row['id']=='0')
    assert component(before)==.2 and component(after)==.9


@pytest.mark.parametrize('change',['artifact','data','geometry'])
def test_model_heatmap_invalidates_cache_when_referenced_inputs_change(tmp_path,monkeypatch,change):
    geography=tmp_path/'geography/nyc_2020_census_tracts.geojson'
    geography.parent.mkdir();geography.write_text('{}')
    config=tmp_path/'config.json';config.write_text('{}')
    package={'tracts':[],'data_release':'fixed-release','release_id':'data-v1'}
    state={'status':'available','model_version':'same-model','artifact_id':'artifact-v1'}
    calls=[]
    monkeypatch.setitem(module.app.config,'SURVIVAL_CONFIG',str(config))
    monkeypatch.setattr(module,'integrated_package',lambda:package)
    monkeypatch.setattr(module,'_load_integrated_package',lambda directory:package)
    monkeypatch.setattr(module,'integrated_directory',lambda:tmp_path)
    monkeypatch.setattr(module,'model_state',lambda *args:(None,state))
    monkeypatch.setattr(module,'tuned_locations',lambda *args,**kwargs:[])
    monkeypatch.setattr(module,'attach_model',lambda *args,**kwargs:([{'geoid':'test'}],{'ranking_mode':'survival_cuisine_gap'}))
    def surface(*args,**kwargs):
        calls.append(True)
        return {'sector':[{'properties':{'score':len(calls)}}],'cell':[]}
    monkeypatch.setattr(module,'concept_surface',surface)
    module.cached_hex_surface.cache_clear()
    client=module.app.test_client()
    url='/api/hex-demand?metric=location_score'
    first=client.get(url)
    assert first.status_code==200
    assert client.get(url).json==first.json and len(calls)==1
    if change=='artifact':state['artifact_id']='artifact-v2'
    elif change=='data':package['release_id']='data-v2'
    else:geography.write_text('{"updated":true}')
    second=client.get(url)
    assert second.status_code==200 and len(calls)==2
    assert second.json['features'][0]['properties']['score']==2
    module.cached_hex_surface.cache_clear()


def test_missing_map_geometry_returns_guidance_without_losing_area_scores(tmp_path,monkeypatch):
    monkeypatch.setattr(module,'integrated_package',lambda:{'data_release':'test','release_id':'test'})
    monkeypatch.setattr(module,'integrated_directory',lambda:tmp_path)
    response=module.app.test_client().get('/api/hex-demand')
    assert response.status_code==503 and response.json['decision_status']=='geography_unavailable'
    assert 'Area scores remain available' in response.json['error']


def test_heatmap_does_not_claim_a_model_surface_after_inference_fails(tmp_path,monkeypatch):
    from model_reliability import AssessmentDataError
    monkeypatch.setattr(module,'_load_integrated_package',lambda directory:{'tracts':[]})
    monkeypatch.setattr(module,'tuned_locations',lambda *args,**kwargs:[])
    monkeypatch.setattr(module,'attach_model',lambda *args,**kwargs:([],{'ranking_mode':'screening'}))
    module.cached_hex_surface.cache_clear()
    with pytest.raises(AssessmentDataError) as error:
        module.cached_hex_surface(tmp_path,Concept(),'restaurant','',8,'location_score',('test-only',))
    assert error.value.code=='model_unavailable'
    module.cached_hex_surface.cache_clear()


def test_invalid_master_rows_cannot_reenter_through_area_catalog_or_inventory(tmp_path,monkeypatch):
    monkeypatch.setenv('GROUNDWORK_DATA_DIR',str(tmp_path))
    columns=['geoid','eligible_for_location_screening','centroid_latitude','centroid_longitude','borough']
    valid=dict(geoid='36081000100',eligible_for_location_screening='true',centroid_latitude='40.74',centroid_longitude='-73.9',borough='Queens')
    conflicting={**valid,'geoid':'36081000200'}
    with (tmp_path/'master_tract_features.csv').open('w',newline='') as handle:
        writer=csv.DictWriter(handle,fieldnames=columns);writer.writeheader()
        writer.writerows([valid,conflicting,{**conflicting,'centroid_latitude':'40.75'},
                         {**valid,'geoid':'36081000300','eligible_for_location_screening':'false','centroid_latitude':'nan'}])
    package=module.integrated_package()
    assert [row['geoid'] for row in package['area_catalog']]==[valid['geoid']]
    assert package['data_quality_issues']['conflicting_tract_identity']==2
    assert package['data_quality_issues']['invalid_tract_coordinates']==1
