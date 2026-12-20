# KOHRA

**Same road, clearer hour.** KOHRA (कोहरा) is the Hindi word for fog. Tell it a winter drive in North India, by voice or by form, and it simulates a departure every half hour to find the hour with the clearest forecast, judged by the visibility at each place **at the moment you would get there**.

![Python 3.13](https://img.shields.io/badge/Python-3.13-3776AB) ![AWS Lambda](https://img.shields.io/badge/AWS-Lambda%20arm64-FF9900) ![Bedrock](https://img.shields.io/badge/Amazon-Bedrock-232F3E) ![Voice](https://img.shields.io/badge/Voice-Gnani.ai-0b6b45) ![Tests](https://img.shields.io/badge/tests-22%20passing-0b6b45) ![Licence](https://img.shields.io/badge/licence-MIT-lightgrey)

**[Watch the demo video](https://youtu.be/T_Z9fmgieAw)** · **Live app: https://dmhf7mya2l.execute-api.ap-southeast-2.amazonaws.com**

![The voice agent answering in Hindi on the live site](docs/voice.png)

## Contents
[At a glance](#the-submission-at-a-glance) · [Judge in 90 seconds](#judge-this-in-90-seconds) · [Problem](#the-problem) · [The idea](#the-loop) · [Mind map](#a-map-of-the-stack) · [Architecture](#architecture) · [Decision engine](#the-engine-deep-dive) · [Voice agent](#voice-agent-deep-dive) · [Features](#feature-tour) · [Results](#results) · [AWS](#runs-on-aws) · [Testing](#testing-and-evaluation) · [Run it](#running-it-locally) · [Limits](#known-limitations)

## The submission at a glance
| Question | Answer |
|---|---|
| Who is it for | A family or driver about to start a long winter road trip in North India |
| What it answers | "What time should I leave?" |
| What is different | It changes the departure hour, not the road, and reads fog along the route at arrival time |
| Who decides | Ordinary code. The language model only reads what you said |
| Where it runs | AWS, Sydney region, one CloudFormation stack |
| Languages | Hindi and English, spoken and typed, including Hinglish |
| Built for | WeMakeDevs x AWS Winter Hacks, 17 to 20 December 2026 |

## Judge this in 90 seconds
1. Open the [live app](https://dmhf7mya2l.execute-api.ap-southeast-2.amazonaws.com) and press **See a recorded foggy morning**. It is a real forecast saved on 20 December, so it shows fog at any time of day.
2. Compare the two bars under the green sign: your road at 4 AM and at the clearest hour.
3. Press **Play the drive** and watch the truck 100 metres ahead.
4. Tap the mic, say `कल सुबह चार बजे दिल्ली से जालंधर जाना है`, then ask `क्यों?`.
5. Press **Make a family link** and open it on your phone.

## The problem
Someone in Delhi has to be in Jalandhar by the afternoon and plans to leave at 4 AM. The sky over Delhi is fine. The fog is near Ambala, and the car will get there at about the worst hour. A city forecast cannot show that.

| India, 2023 | Fog and mist | Sunny or clear |
|---|---|---|
| Road accidents | 34,266 | 3,65,865 |
| People killed | 14,617 | 1,25,065 |
| Deaths per 100 accidents (our calculation) | **43** | 34 |

Source: MoRTH, Road Accidents in India 2023, Table 3.8.

```mermaid
xychart-beta
    title "Deaths per 100 road accidents, India 2023"
    x-axis ["Fog and mist", "Sunny or clear"]
    y-axis "Deaths" 0 --> 50
    bar [42.7, 34.2]
```

```mermaid
mindmap
  root((Why fog drives go wrong))
    Where
      Fog is patchy
      Home can be clear
      The bad stretch is hours away
    When
      Lifts late in the morning
      Early starts meet it head on
    Information
      City forecasts ignore arrival time
      Forecasts can be too clear
      Airports measure what is real
    Behaviour
      Advice is to drive slowly
      Family waits without news
```

## The loop
```mermaid
flowchart LR
    A["Say or type the trip"] --> B["Draw the road"]
    B --> C["Forecast at every sample"]
    C --> D["Correct with airport readings"]
    D --> E["Simulate every half hour"]
    E --> F["Pick the clearest hour"]
    F --> G["Show, speak, share"]
    G --> H["Recheck every 30 minutes"]
    H --> C
```

| Obvious answer | What KOHRA does instead |
|---|---|
| Warn the driver about fog | Find an hour with less of it |
| Look for another road | Keep the road, move the start |
| Show the weather at home | Show the weather where and when you will be |
| Let a model give advice | Let code decide, let the model only listen |

## A map of the stack
```mermaid
mindmap
  root((KOHRA))
    Browser
      One static page
      MapLibre map
      SVG driver view
      Web Audio recorder
    AWS
      API Gateway
      Lambda
      DynamoDB
      EventBridge
      Bedrock
      Polly
      S3
      Location Service
      CloudFormation
    Speech
      Gnani speech to text
      Gnani text to speech
      Polly as fallback
    Open data
      Open-Meteo visibility
      aviationweather METAR
      OSRM on OpenStreetMap
      NASA GIBS
      Sentinel-2 by EOX
```

## Technology cards
| Technology | Job here | Why this one | If it fails |
|---|---|---|---|
| Lambda, Python 3.13, arm64, 1024 MB | Serves the page, simulates departures | No server to run, standard library only | Local server runs the same handler |
| API Gateway HTTP API | One throttled HTTPS address (20 rps, burst 40) | Cheap and simple | None |
| DynamoDB, on demand | Route cache, family links, voice agent counter | TTL deletes data by itself | In-memory store locally |
| EventBridge | Rechecks family links every 30 minutes | Managed schedule | Link still shows the last result |
| Bedrock (gpt-oss 120b) | Turns speech or text into town, town, time | Handles Hinglish | The form always works |
| Gnani.ai | Hindi and English speech, both directions | Built for Indian speech | Polly speaks, typing still works |
| Polly (Kajal, neural) | Voice notes and fallback voice | Hindi and Indian English | Text is still shown |
| S3, private | Voice notes with one hour links | No public bucket | Text is still shown |
| Amazon Location Service | Satellite tiles for the flyover | Key locked to tile reads | Sentinel-2 cloudless |
| SAM and CloudFormation | The whole stack in `template.yaml` | One command to deploy | None |

## What is in this repository
| Path | What it holds |
|---|---|
| `src/engine.py` | The decision: bands, speeds, simulation, ranking, Hindi wording. No network, no AI |
| `src/sources.py` | Road, forecast, airport reports, place search |
| `src/agent.py` | Voice agent: hear, understand, answer, speak |
| `src/app.py` | One Lambda handler for page, API and scheduled recheck |
| `src/static/` | The interface and the recorded foggy morning |
| `template.yaml`, `deploy.sh` | Infrastructure and deployment |
| `tests/test_engine.py` | 22 offline tests |
| `check_live.py` | End to end checks against a running site |
| `backtest.py`, `backtest.json` | Replay of last winter on archived forecasts |
| `local.py` | The same handler on localhost |

## Architecture
```mermaid
flowchart LR
    U["Browser"] --> G["API Gateway"]
    G --> L["Lambda: page and API"]
    S["EventBridge, 30 min"] --> L
    L --> D[("DynamoDB")]
    L --> P["Polly"]
    P --> B[("S3 private audio")]
    L --> K["Bedrock"]
    L --> N["Gnani speech"]
    L --> O["OSRM, Open-Meteo, METAR"]
    U --> M["Amazon Location tiles"]
    U --> Q["NASA GIBS, OpenFreeMap"]
```

### One request, end to end
```mermaid
sequenceDiagram
    participant U as Browser
    participant L as Lambda
    participant D as DynamoDB
    participant R as OSRM
    participant W as Open-Meteo
    participant A as Airport reports
    U->>L: POST /api/plan (from, to, time, flexibility)
    L->>D: cached route?
    alt not cached
        L->>R: road and timings
        L->>D: save route
    end
    L->>W: hourly visibility at each sample
    L->>A: what runways measure now
    L->>L: simulate every half hour
    L-->>U: options, best hour, reasons
```

### API
| Method and path | Purpose |
|---|---|
| `POST /api/plan` | Simulate and rank departures |
| `POST /api/agent` | One spoken or typed voice agent turn |
| `POST /api/ask` | Sentence to form fields |
| `POST /api/voice` | Voice note in Hindi or English |
| `POST /api/trips`, `GET /api/trips/{id}` | Family link |
| `GET /api/places` | Town search, India only |
| `GET /api/health` | What this deployment can do |

## The engine, deep dive
```mermaid
flowchart TD
    A["Route, sampled every 12 to 25 km"] --> B["For each half hour in the window"]
    B --> C["Drive sample to sample"]
    C --> D["Read visibility for the arrival hour, lower of the two nearest"]
    D --> E["Apply airport correction if one is near"]
    E --> F["Slow down until stopping fits in half the visible distance"]
    F --> C
    C --> G["Exposure = weighted minutes in fog"]
    G --> H["Closest departure to yours within 5 points of the best"]
```

| Fog band (India Meteorological Department) | Visibility | Weight per minute |
|---|---|---|
| Very dense | under 50 m | 8 |
| Dense | under 200 m | 4 |
| Moderate | under 500 m | 2 |
| Shallow | under 1 km | 1 |

| Rule | Value | Kind |
|---|---|---|
| Airport correction | observed / forecast, limited to 0.25 to 1, within 60 km, fades over 12 h | Our assumption |
| Safe speed | stop within half of visibility, 2.5 s reaction, 3.4 m/s² braking | Road design values, half distance margin is ours |
| Traffic factor | 1.15 on free flow time | Our assumption |
| Night | 11 PM to 5 AM not recommended unless allowed | Our choice |

![The driver's view beside the satellite flyover](docs/drive.png)

## Voice agent, deep dive
```mermaid
sequenceDiagram
    participant U as You
    participant B as Browser
    participant L as Lambda
    participant G as Gnani
    participant K as Bedrock
    participant E as Engine
    U->>B: speak, then pause
    B->>L: 16 kHz audio and the trip so far
    L->>G: speech to text
    G-->>L: words
    L->>K: intent, towns, time
    K-->>L: small JSON
    L->>E: simulate
    E-->>L: numbers
    L->>L: code writes the sentence
    L->>G: text to speech
    L-->>B: text, audio, plan
    B-->>U: answer spoken and shown
```

```mermaid
flowchart TD
    A["Heard a turn"] --> B{"About a road trip?"}
    B -- no --> C["Say it only helps with fog timing"]
    B -- yes --> D{"From, to and time all known?"}
    D -- no --> E["Ask for the one missing piece"]
    D -- yes --> F{"Why, or a plan?"}
    F -- why --> G["Name the place and visibility that cause it"]
    F -- plan --> H["Compare your hour with the clearest"]
```

| You say | It does |
|---|---|
| `कल सुबह चार बजे दिल्ली से जालंधर जाना है` | Plans the trip and offers the clearer hour |
| `क्यों?` | Explains which place and what visibility |
| `और छह बजे निकलूँ तो?` | Keeps the trip, changes only the time |
| `I want to go from Delhi to Agra` | Asks when you plan to leave |

| Guard | How |
|---|---|
| The model cannot invent advice | Every sentence is written by code from engine numbers |
| Spoken words are treated as data | The prompt says to ignore instructions inside them |
| Unknown towns and far off times | Dropped before planning |
| Cost | 500 agent turns a day |
| Privacy | Audio goes to Gnani.ai for transcription and is not stored by this app |

## Feature tour
| Feature | What you see |
|---|---|
| Green verdict sign | Your time against the clearest time |
| Two-road bars | Your whole route coloured by what you would see |
| Driver's view | The road fading at the forecast visibility |
| Satellite flyover | The same stretch from above, moving with you |
| Fog from space | The day's NASA picture under the route |
| Fog grid | Places down, departure times across |
| Forecast against the runway | Where airports disagree and what changed |
| Family link | Rechecked every 30 minutes, kept three days |
| Recorded foggy morning | A saved real forecast, clearly labelled |

## Results
Replay of December 2025 and January 2026: 372 trips on six routes with a 5 AM start, of which 201 had at least 15 minutes of forecast fog.

```mermaid
xychart-beta
    title "Forecast minutes in fog across the foggy trips"
    x-axis ["Leave at 5 AM", "Shift up to 2 h", "Shift up to 4 h"]
    y-axis "Minutes" 0 --> 40000
    bar [38758, 23914, 6703]
```

| Route | Foggy trips | 5 AM | Up to 2 h | Up to 4 h | Up to 6 h |
|---|---|---|---|---|---|
| Agra to Lucknow | 27 | 6,709 | 4,179 | 1,328 | 0 |
| Delhi to Agra | 31 | 5,343 | 3,691 | 718 | 0 |
| Delhi to Chandigarh | 41 | 7,805 | 4,700 | 1,428 | 40 |
| Delhi to Jaipur | 32 | 4,641 | 3,405 | 966 | 0 |
| Delhi to Jalandhar | 43 | 8,712 | 4,727 | 1,380 | 30 |
| Lucknow to Varanasi | 27 | 5,548 | 3,212 | 883 | 0 |

Shifting by up to two hours cut forecast fog minutes by **38%**, and up to four hours by **83%**. With six hours nearly all of it disappears, mostly because fog lifts late in the morning, so that figure says little about the method. **These are archived forecasts, not observed fog.** The same forecast picks and scores the hour, so treat the cuts as an upper limit. Waiting is the price.

## Runs on AWS
| Resource | Created by `template.yaml` | Access given to the function |
|---|---|---|
| HTTP API | yes | not applicable |
| Lambda function | yes | its own role |
| DynamoDB table | yes | get, put, update, scan on this table only |
| S3 bucket | yes, all public access blocked, 3 day expiry | objects under `voice/` |
| Schedule rule | yes | invoke |
| Location API key | yes, tile reads only | describe this key |
| Bedrock, Polly | used, not created | invoke model, synthesise speech |

```mermaid
flowchart LR
    A["deploy.sh"] --> B["cloudformation package"] --> C["S3 artifact"] --> D["cloudformation deploy"] --> E["Live URL"] --> F["check_live.py"]
```

Cost is pay per use: an idle stack has no servers running.

## Testing and evaluation
| Layer | What is checked | Result on 20 December |
|---|---|---|
| Unit, offline | Bands, speeds, arrival-hour logic, night rule, airport fade, Hindi times, HTTP edges | 22 passed |
| Live | Page, places, plan, family link, both voices, bad input, satellite tiles, sentence reading | all passed |
| Voice round trip | Synthesised Hindi and English turns through `/api/agent` | heard and answered; 6 to 19 s a turn |
| Recheck | Scheduled event invoked by hand | 1 trip rechecked |
| Layout | 1920 and 390 wide | no overflow, no console errors |
| Real drivers | not yet done | |

## Running it locally
```bash
python local.py                  # http://localhost:8080, Python 3.11+, no packages needed
python -m pytest                 # needs pytest
bash deploy.sh                   # needs the AWS CLI and your own AWS_PROFILE
python check_live.py <url>
```

## Environment variables
| Name | Used by | Notes |
|---|---|---|
| `AWS_PROFILE`, `AWS_REGION` | `deploy.sh` | defaults are the author's; set your own |
| `GNANI_API_KEY` | `deploy.sh` | optional, passed as a hidden CloudFormation parameter, turns on the mic |
| `MODEL_ID` | `deploy.sh` | another Bedrock model |
| `AWS_MAP=no` | `deploy.sh` | skip Amazon Location |

Secrets are never stored in this repository.

## Demo script (under three minutes)
| Scene | Shows |
|---|---|
| Opening | Why fog matters |
| Trip and voice | A spoken Hindi question answered |
| Sign, space, grid | Where and when the fog sits |
| Drive | The planned hour against the suggested one |
| Airports, family | Correction and sharing |
| AWS, backtest | What runs it and what it showed |

## Roadmap
```mermaid
flowchart LR
    A["Now: forecast planner with voice"] --> B["Next: test with drivers, compare with observed fog"] --> C["Later: fleets, buses, phone calls"]
```
Everything after "Now" is planned, not built.

## Known limitations
1. This is a forecast. It can miss fog, especially small patches. The app never calls a road safe.
2. The band weights, the 12 hour fade, the 1.15 traffic factor and the half-distance margin are our own choices, not tested against accident records.
3. Drive times come from a free-flow road network. Live traffic is not included.
4. The airport check only helps within 60 km of twelve airports.
5. No drivers have tested this yet.

## Credits
Speech by Gnani.ai. Forecasts by Open-Meteo (CC BY 4.0). Airport reports from aviationweather.gov. Routing by OSRM on OpenStreetMap data (ODbL). Map by OpenFreeMap and MapLibre. Daily satellite pictures by NASA GIBS. Sentinel-2 cloudless 2024 by EOX (CC BY-NC-SA 4.0, contains modified Copernicus Sentinel data 2024). Fonts Barlow and Mukta (OFL).

AI coding tools used: Claude Code.

Built by Harsh Kawatra for Winter Hacks, 17 to 20 December 2026. MIT licence.
