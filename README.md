# Taney's source for jinsb

This is a GPL-3.0 fork of [elixss/jinsb-source](https://github.com/elixss/jinsb-source). CameraClick is modified; DuoLeft is unchanged. Dock5 Keeper is new. Credit for the original tweaks belongs to elixss.

Add this address in jinsb's Sources tab, or in Samae's Tweak Sources:

    https://raw.githubusercontent.com/taney/jinsb-source/main/public

| tweak | what it does |
|---|---|
| CameraClick (Halide) | one, two and three clicks of Camera Control, and a hold, each run an action you choose |
| DuoLeft | the closed iPhone Duo for the left hand: dock, clock, status icons, Dynamic Island and the controls of apps on the left; two taps on a side edge switch sides |
| Dock5 Keeper | remembers the fifth dock icon and puts it back when the dock can hold five icons again |

Defaults: one click toggles ClipLog, two clicks open Halide (`com.chromanoir.Zeit`), three clicks open Apple Camera (`com.apple.camera`), and a hold toggles the flashlight. Each of those four slots can be set to Nothing, Action Button, Flashlight, Silent Mode, ClipLog, Camera, Halide, Open app, or Shortcut.

ClipLog is jinsb's clipboard panel. CameraClick posts the Darwin notification `com.34306.cliplog.toggle`, which both the built-in ClipLog tweak and its resident script listen for. Both implementations close the panel when it is already open, so the action toggles: a click opens ClipLog, and a click while it is open hides it. If neither `CLPanel` nor `JinsbClipLogPanel` is loaded, the tweak logs that ClipLog is not running.

Open app uses that slot's app list: Apple Camera, Halide, Blackmagic Camera (`com.blackmagic-design.DaVinciCamera`), Kino (`camera.lux.kino`), ProCamera (`com.cocologics.ProCamera`), Obscura (`com.benricemccarthy.obscura-3`), or Custom with that slot's bundle id text field. Those bundle ids were checked against Apple's App Store lookup. jinsb's settings format cannot list the apps installed on the phone, so there is no live app picker. Shortcut runs a named shortcut the same way RealActionButton does, using that slot's shortcut name.

Hold timing defaults to Match Action Button. SpringBoard stores that timeout on the Action Button's `SBHIDButtonStateArbiter` as `longPressTimeout`, which `SBActionHardwareButton` copies from `SBActionButtonParameters.longPressTime` (and from `longPressTimeWhenSuppressed` in some suppression states). The tweak reads the live arbiter value, then the parameters or settings if needed. If none of those can be read, it logs and falls back to 1 second, the hold the original CameraClick already used when it showed the Action Button. The numeric SpringBoard default was not recovered from the iOS 26.1 decompile, so that fallback is not claimed to be Apple's default. Manual hold timing uses the slider.

The hold fires when the time is reached, while the button is still down, and does not also count as a click. When two or three clicks are set, a single click waits the **Wait for the next click** time before it fires. That wait defaults to 275 ms.

Camera, Halide and Open app go through Camera Control's click-launch, which is the path that also works on the Lock Screen. That call takes a bundle id, but it is untested here whether iOS always honours a third-party id. If the chosen app is not in front shortly afterwards, the tweak opens it with SpringBoard's ordinary launch. On the Lock Screen that ordinary launch may ask you to unlock.

While a camera app is open, iOS gives Camera Control to that app. CameraClick leaves those clicks alone, so they stay shutter presses. Switching from one camera app to another from inside the open camera app is not supported, because the open camera app receives the clicks as shutter presses.

**Quit camera when locking** defaults to on. When the side button locks the phone and the app in front is Apple Camera, Halide, Blackmagic Camera, Kino, ProCamera, Obscura, or a custom bundle id with **Treat as camera app** on, CameraClick quits that app with `FBSSystemService` `terminateApplication:forReason:andReport:withDescription:`, reason 1. The side-button path is `SBLockHardwareButton` `singlePress:` (or `singlePress`, or `SBLockHardwareButtonActions` `performSinglePressAction`). On iOS 16 that press leads to `SBSleepWakeHardwareButtonInteraction` `_performSleep` and then the lock. Auto-lock is a different path and does not quit the camera. `SBLockScreenManager` `lockUIFromSource:withOptions:` is used by both the button and auto-lock, and the source numbers were not recovered for iOS 27.1, so CameraClick does not key off that method. A side-button press while the phone is already locked is treated as a wake, so a camera opened from the Lock Screen is not quit. This lock hook and the quit call are not tested on the iPhone Duo with iOS 27.1.

Dock5 Keeper is for the iPhone Duo dock after jinsb's Dock5 has let that dock hold five icons. Keeper does not change the dock size. While the dock model has five icons, and the Home Screen is not in jiggle mode, a folder is not open, and no icon drag is in progress, it saves the fifth icon's node identifier and bundle id. **Fifth icon bundle id** overrides that saved icon when it is not empty. **Restore automatically** defaults to on.

Once per Dock5 enable, and once after a respring, if the dock can hold five icons and has exactly four, Keeper looks up the saved icon with `SBHIconModel` `leafIconForIdentifier:`. It acts only when that icon is on a root or folder list and is not already in the dock. The move is one call: `SBIconListModel` `insertIcon:atIndex:` on the dock list, at index 4. Keeper does not call `removeIcon:`. After the call it checks that the icon is in the dock. If it is, Keeper marks the icon state dirty and asks `SBHIconModel` to save. If it is not, Keeper logs that and, when the icon is also missing from its old list, inserts it back into that list at the index it had.

Keeper 1.3 does not poll every 4 seconds. At start, when the tweak is switched on, and when **Restore automatically** or **Fifth icon bundle id** changes, it checks every 0.4 seconds for up to 15 seconds, until Dock5 has widened the dock and the save or restore has finished, or until that wait is no longer needed. Then it stops. A steady timer would keep waking SpringBoard while the dock is already settled. After that, Keeper checks again only when Home Screen editing ends, and after unlock or the screen turning on. Editing end is `SBHIconManager` `setEditing:` (and the `fromIconListView:` and `withFeedbackBehavior:` forms), passed through, so a new fifth icon can be saved. Unlock is `SBLockScreenManager` `unlockUIFromSource:withOptions:`. Screen on is `SBBacklightController` `turnOnScreenFullyWithBacklightSource:`. Those two start a 5 second check, in case SpringBoard rebuilt the dock and Dock5 widened it again. These hooks are not tested on the iPhone Duo with iOS 27.1.

iOS 26 SpringBoardHome headers declare `insertIcon:atIndex:` on `SBIconListModel`, and on the same class `removeIconFromOtherPositionsInHierarchy:forInsertingAtIndex:removeIfAlreadyContained:gridCellInfoOptions:mutationOptions:`. The drop path that starts at `SBIconDragManager` `performIconDropInDestinationListIfPossibleWithDraggedIcons:inIconListView:placeholderGridPath:placeholderGridSizeClass:dropSession:` was not decompiled here, and an iOS 27 header dump was not readable. A public iOS 15.1 crash report shows `insertIcon:atIndex:` calling `insertIcons:atIndex:options:`. The hierarchy removal is named as part of inserting. These calls are not tested on the iPhone Duo with iOS 27.1.

Keeper 1.0 called `removeIcon:` and then `insertIcon:atIndex:` from a timer, including during a drag. `removeIcon:` is the call that takes the icon out of its list. If the following insert does not land, the icon is gone from the dock.

`tweaks/` holds the sources, `public/` is made from them with jinsb's `tools/make_source.py . -o public`. Tests: `node tests/cameraclick.test.js`, `node tests/duoleft.test.js`, `node tests/dock5keeper.test.js`.

DuoLeft is also an [app of its own](https://github.com/elixss/DuoLeft), CameraClick [too](https://github.com/elixss/CameraClick). Use either the app or the tweak, not both at the same time. In the custom jinsb 2.3.2 build, double-tapping an edge saves the new side in the **Controls on the left** setting, so it survives reopening jinsb. On older builds without `setPref`, the gesture switches sides only until jinsb reloads the setting. That 2.3.2 build also has a **Change Tweak Setting** Shortcuts action that can toggle this setting ([upstream PR](https://github.com/34306/jinsb/pull/112)).

The original CameraClick 1.0 and DuoLeft 1.4 were tested by elixss on an iPhone Duo with iOS 27.2.1, in jinsb 2.3.0 and a custom build of 2.3.2. This fork is meant for an iPhone Duo on iOS 27.1; that combination is not tested here. CameraClick also needs an iPhone with Camera Control; its Action Button choice needs an Action Button, or an iPhone Duo on which it was turned on with the CameraClick app. DuoLeft is based on DuoMirror from [jinsb](https://github.com/34306/jinsb) by 34306.

The source is published under the [GPL-3.0](LICENSE).
