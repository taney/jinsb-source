# elixss' source for jinsb

Add this address in jinsb's Sources tab, or in Samae's Tweak Sources:

    https://raw.githubusercontent.com/elixss/jinsb-source/main/public

| tweak | what it does |
|---|---|
| CameraClick | one, two and three clicks of Camera Control run the Action Button's action, the flashlight, the camera or Silent Mode |

`tweaks/` holds the sources, `public/` is made from them with jinsb's `tools/make_source.py . -o public`. Test: `node tests/cameraclick.test.js`.
