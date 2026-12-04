# YAMNet tools

The listener page tells music apart from talking, clapping and other noises with Google's **YAMNet** sound classifier (Apache License 2.0), run in plain JavaScript by `listener/src/yamnet.js`. These two scripts packed the model into `listener/src/yam_payload.js` and `labels.json`. They're here so the work can be repeated. You don't need them to build or change MusicCat.

1. Get YAMNet's classification model in TensorFlow Lite format, the version with its class list inside (published by Google as `google/yamnet`, TFLite "classification"). Save it here as `yamnet.tflite`. The copy MusicCat used has the MD5 checksum `e962c7ac840c6af635959491bb65959a`.
2. `pip install tflite numpy`
3. `python3 extract.py` reads the layers, weights, audio front end and class names out of the model.
4. `python3 build_payload.py` writes `../../listener/src/yam_payload.js` and copies `labels.json` next to it.
5. `python3 ../../listener/src/build.py` makes a new page.
