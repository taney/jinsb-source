# Taney's source for jinsb

This is a GPL-3.0 fork of [elixss/jinsb-source](https://github.com/elixss/jinsb-source). CameraClick is modified; DuoLeft is unchanged. Credit for the original tweaks belongs to elixss.

Add this address in jinsb's Sources tab, or in Samae's Tweak Sources:

    https://raw.githubusercontent.com/taney/jinsb-source/main/public

| tweak | what it does |
|---|---|
| CameraClick (Halide) | one, two and three clicks of Camera Control, and a hold, each run an action you choose |
| DuoLeft | the closed iPhone Duo for the left hand: dock, clock, status icons, Dynamic Island and the controls of apps on the left; two taps on a side edge switch sides |

Defaults: one click toggles ClipLog, two clicks open Halide (`com.chromanoir.Zeit`), three clicks open Apple Camera (`com.apple.camera`), and a hold toggles the flashlight. Each of those four slots can be set to Nothing, Action Button, Flashlight, Silent Mode, ClipLog, Camera, Halide, Open app, or Shortcut.

ClipLog is jinsb's clipboard panel. CameraClick posts the Darwin notification `com.34306.cliplog.toggle`, which both the built-in ClipLog tweak and its resident script listen for. Both implementations close the panel when it is already open, so the action toggles: a click opens ClipLog, and a click while it is open hides it. If neither `CLPanel` nor `JinsbClipLogPanel` is loaded, the tweak logs that ClipLog is not running.

A camera app is Apple Camera, Halide, Blackmagic Camera (`com.blackmagic-design.DaVinciCamera`), Kino (`camera.lux.kino`), ProCamera (`com.cocologics.ProCamera`), Obscura (`com.benricemccarthy.obscura-3`), or a custom bundle id whose slot has **Treat as camera app** turned on. That switch defaults to off. Any other Open app target, and Shortcut, only opens: repeating the combo does not close it, and a camera switch never quits it.

While a camera app is in front, a single click stays the shutter. The same two- or three-click combo that opens the camera app in front closes it. CameraClick then returns to the app that was in front before that camera was opened, or to the Home Screen if it was opened from there. On the Lock Screen it quits the camera and leaves the Lock Screen; it does not launch another app, so it does not ask to unlock. A different combo that opens another camera app switches to that app. **Quit the previous camera app** defaults to on and ends the camera you leave, so the two apps do not keep the camera at the same time. Turn it off to leave the previous camera in the background.

Those switch and close clicks are held back from the camera app, so the first click of a double or triple click is not a shutter. The cost is that a single click takes the photo after **Wait for the next click** (275 ms by default) instead of at once. A press held longer than about 0.22 s is handed back to the camera app, so click-and-hold can still start a video. Whether holding back `SBCaptureHardwareButton` `_captureButtonGestureRecognizerAction:` is enough to stop the shutter is not tested on a phone: the click is replayed afterwards with `_handleButtonDownAtTimestamp:isAccessibilityEvent:` and `_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:`. Flashlight, ClipLog, Silent Mode, Action Button, Shortcut, and a non-camera Open app do not run from a click while a camera app is in front; the camera keeps those clicks, as before.

Open app uses that slot's app list: the camera apps above, or Custom with that slot's bundle id text field. Those bundle ids were checked against Apple's App Store lookup. jinsb's settings format cannot list the apps installed on the phone, so there is no live app picker. Shortcut runs a named shortcut the same way RealActionButton does, using that slot's shortcut name.

Hold timing defaults to Match Action Button. SpringBoard stores that timeout on the Action Button's `SBHIDButtonStateArbiter` as `longPressTimeout`, which `SBActionHardwareButton` copies from `SBActionButtonParameters.longPressTime` (and from `longPressTimeWhenSuppressed` in some suppression states). The tweak reads the live arbiter value, then the parameters or settings if needed. If none of those can be read, it logs and falls back to 1 second, the hold the original CameraClick already used when it showed the Action Button. The numeric SpringBoard default was not recovered from the iOS 26.1 decompile, so that fallback is not claimed to be Apple's default. Manual hold timing uses the slider.

The hold fires when the time is reached, while the button is still down, and does not also count as a click. When two or three clicks are set, a single click waits the **Wait for the next click** time before it fires. That wait defaults to 275 ms.

Camera, Halide and Open app go through Camera Control's click-launch, which is the path that also works on the Lock Screen. That call takes a bundle id, but it is untested here whether iOS always honours a third-party id. If the chosen app is not in front shortly afterwards, the tweak opens it with SpringBoard's ordinary launch. On the Lock Screen that ordinary launch may ask you to unlock.

`tweaks/` holds the sources, `public/` is made from them with jinsb's `tools/make_source.py . -o public`. Tests: `node tests/cameraclick.test.js`, `node tests/duoleft.test.js`.

DuoLeft is also an [app of its own](https://github.com/elixss/DuoLeft), CameraClick [too](https://github.com/elixss/CameraClick). Use either the app or the tweak, not both at the same time. In the custom jinsb 2.3.2 build, double-tapping an edge saves the new side in the **Controls on the left** setting, so it survives reopening jinsb. On older builds without `setPref`, the gesture switches sides only until jinsb reloads the setting. That 2.3.2 build also has a **Change Tweak Setting** Shortcuts action that can toggle this setting ([upstream PR](https://github.com/34306/jinsb/pull/112)).

The original CameraClick 1.0 and DuoLeft 1.4 were tested by elixss on an iPhone Duo with iOS 27.2.1, in jinsb 2.3.0 and a custom build of 2.3.2. This fork is meant for an iPhone Duo on iOS 27.1; that combination is not tested here. CameraClick also needs an iPhone with Camera Control; its Action Button choice needs an Action Button, or an iPhone Duo on which it was turned on with the CameraClick app. DuoLeft is based on DuoMirror from [jinsb](https://github.com/34306/jinsb) by 34306.

The source is published under the [GPL-3.0](LICENSE).
