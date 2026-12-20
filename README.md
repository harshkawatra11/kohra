# KOHRA

**Same road, clearer hour.** KOHRA is the Hindi word for fog. Enter a winter drive in North India and see which hour has the clearest forecast, based on the visibility at each place when you would reach it.

Live: https://dmhf7mya2l.execute-api.ap-southeast-2.amazonaws.com | Video: {{VIDEO_URL}}

## Judge this in 90 seconds
1. Open the live link and press **See a recorded foggy morning**. It is a real forecast saved on 20 December, so it shows fog at any time of day.
2. Compare the two bars under the sign: your road at 4 AM and at the clearest hour. Then, in the grid, read down the yellow column. That is the planned 4 AM departure. Then read down the green one.
3. Press **Play the drive** and watch the truck 100 metres ahead.
4. Tap the mic and say "कल सुबह चार बजे दिल्ली से जालंधर जाना है", then ask "क्यों?". The answer is spoken back.
5. Plan your own trip with the form, then press **हिंदी में सुनें** for the voice note.
6. Press **Make a family link** and open it on your phone.

## The problem
Someone in Delhi has to be in Jalandhar by the afternoon and plans to leave at 4 AM. The sky over Delhi is fine. The fog is near Ambala, and the car will get there at about the worst hour. A city forecast cannot show that.

In 2023, 34,266 road accidents in India happened in foggy or misty weather and 14,617 people were killed in them. That is 43 deaths for every 100 accidents, against 34 in clear weather (MoRTH, Road Accidents in India 2023, Table 3.8; the ratios are our calculation).

## How it decides
1. The road is sampled every 12 to 25 km.
2. Every half hour in your window is simulated. The car reaches each sample at its own time and meets the forecast for that hour.
3. Airports near the road measure visibility. If one reports worse than the forecast, the forecast nearby is lowered. The correction fades over 12 hours.
4. In fog the simulated car slows until it can stop within half of what is visible, which moves every later arrival.
5. Minutes in fog are weighted by India Meteorological Department bands. The answer is the departure closest to yours that is within a small margin of the best.

Ordinary code makes the decision. The language model only turns a typed sentence into form fields.

## Where AWS fits
| Service | Job |
|---|---|
| API Gateway | One throttled HTTPS address for the page and the API |
| Lambda | Serves the page, reads the sources, simulates every departure |
| DynamoDB | Saved routes and family links, deleted after three days |
| EventBridge | Rechecks every family link each 30 minutes |
| Polly (Kajal, neural) | Hindi and English voice notes |
| S3 | Private audio with links that expire in an hour |
| Bedrock | Reads a trip typed or spoken in English, Hindi or Hinglish |
| Amazon Location Service | Satellite tiles for the flyover |
| SAM and CloudFormation | The whole stack in `template.yaml` |

The voice agent uses Gnani.ai for speech to text and text to speech, with Polly as the fallback voice. The words of every answer are written by code from the planner's numbers.

## What we found
I replayed 372 trips on six routes with archived forecasts from December 2025 and January 2026. On the 201 trips with at least 15 minutes of fog at a 5 AM start, shifting by up to two hours cut forecast minutes in fog by 38%, and up to four hours by 83%. Fog usually clears late in the morning, so waiting is the cost. The same forecast picks and scores the hour, so this is an upper limit, not a measurement of real fog.

## Limits
1. This is a forecast. It can miss fog, especially small patches. The app never calls a road safe.
2. The band weights, the 12 hour fade, the 1.15 traffic factor and the half-distance stopping margin are our own choices. They have not been tested against accident records.
3. Drive times come from a free-flow road network. Live traffic is not included.
4. The airport check only helps within 60 km of twelve airports.
5. No drivers have tested this yet.

## Run it
```
python local.py                 # http://localhost:8080, Python 3.11 or later, no packages needed
python -m pytest                # needs pytest
bash deploy.sh                  # needs the AWS CLI and your own AWS_PROFILE
```

## Privacy
No login, names or phone numbers. Voice agent audio is sent to Gnani.ai to be transcribed and is not stored by this app. A family link stores the two places, the time and the result for three days.

## Credits
Speech by Gnani.ai. Forecasts by Open-Meteo (CC BY 4.0). Airport reports from aviationweather.gov. Routing by OSRM on OpenStreetMap data (ODbL). Map by OpenFreeMap and MapLibre. Daily satellite pictures by NASA GIBS. Sentinel-2 cloudless 2024 by EOX (CC BY-NC-SA 4.0, contains modified Copernicus Sentinel data 2024). Road photos by Mapillary contributors (CC BY-SA 4.0). Fonts Barlow and Mukta (OFL).

AI coding tools used: Claude Code.

Built by Harsh Kawatra for Winter Hacks, 17 to 20 December 2026. MIT licence.
