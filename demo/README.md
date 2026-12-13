# Dashboard Application

The Flask application underlies Groundwork's features including location search, market analysis, and other advising tools. JavaScript is used to render maps via MapLibre GL JS and charts with Chart.js. 

## Run

From the repository root of the [`finalized-groundwork-otis` distribution](https://github.com/RumiaKitinari/GroundworkNYC/tree/finalized-groundwork-otis), first install a supported version of Python: the minimum Python version is 3.12. 

Then, install and start the complete bundled application:

```sh
python3.12 start_groundwork.py
```


The launcher will install dependencies and verified runtime assets, and then instantiate the application on local URL **http://127.0.0.1:5001**. 

To verify the success of the instillation, append `--check`. 
To select another port, append `--port XXXX`.

## Main Components

- `app.py`: Request validation, application APIs and workspace integration.
- `templates/` and `static/`: Page structure, styles, navigation and client behavior.
- `survival_inference.py`, `atharv_model.py` and `atharv_features.py`: Checked research-model connection and native inference.
- `scoring.py` and `evidence_policy.py`: Separate screening indices and evidence rules.
- `menu_data.py`, `menu_planning.py`, `economics.py` and `financials.py`: Recipe, menu and operating calculations.
- `advisor_chat.py`, `site_advisor.py` and `decision_lab.py`: Evidence-based dialogue and scenarios.

## Other Documentation

- [Project overview and screenshots](../README.md)
- [Architecture and development](../docs/ARCHITECTURE.md)
- [Models and data](../docs/MODELS_AND_DATA.md)
- [Production configuration and backups](RELEASE.md)
- [Advisor configuration](SITE_ADVISOR.md)
