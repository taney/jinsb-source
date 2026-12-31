# elixss' source for jinsb

Add this address in jinsb's Sources tab, or in Samae's Tweak Sources:

    https://raw.githubusercontent.com/elixss/jinsb-source/main/public

| tweak | what it does |
|---|---|
| CameraClick | one, two and three clicks of Camera Control run the Action Button's action, the flashlight, the camera or Silent Mode |
| DuoLeft | the closed iPhone Duo for the left hand: dock, clock, status icons, Dynamic Island and the controls of apps on the left; two taps on a side edge switch sides |

`tweaks/` holds the sources, `public/` is made from them with jinsb's `tools/make_source.py . -o public`. Tests: `node tests/cameraclick.test.js`, `node tests/duoleft.test.js`.

DuoLeft is also an [app of its own](https://github.com/elixss/DuoLeft), CameraClick [too](https://github.com/elixss/CameraClick). Use either the app or the tweak, not both at the same time. In the tweak a switch of sides by double-tap lasts until jinsb is opened again; the setting decides then.

Both tweaks were tested on an iPhone Duo with iOS 27.2.1 and jinsb 2.3.0. CameraClick also needs an iPhone with Camera Control; its Action Button choice needs an Action Button, or an iPhone Duo on which it was turned on with the CameraClick app. DuoLeft is based on DuoMirror from [jinsb](https://github.com/34306/jinsb) by 34306.

The source is published under the [GPL-3.0](LICENSE).
