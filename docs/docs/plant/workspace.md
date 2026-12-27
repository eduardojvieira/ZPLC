---
title: 'The plant in the workbench'
sidebar_label: 'The plant in the workbench'
description: 'Where the plant lives in ZPLC: the Plant activity, Add a plant, the plant map editor, the Inspector for a part, the Edit menu commands and the inputs that the plant sets.'
tags: [plant, workbench]
---

# The plant in the workbench

The plant has a home in each region of the workbench. The **Plant activity** of the rail lists the scene and its signals, the **plant document** of the editor area shows the plant and runs it with your program, the **plant map editor** binds its signals to your variables, and the **Inspector** holds the settings of the part you select while you edit the scene. This page says where each control is. What a plant is, and what it is not, is in [The plant](./index.md); building a scene step by step is in [The scene editor](./scene-editor.md).

## The Plant activity

Choose **Plant** on the activity rail, or run **Show the plant sidebar** from the command palette.

{/* capture-pending: screens/plant-activity-en.png (U3-D2) */}

- **No plant open.** The view says "No plant is open" and offers **Add a plant**, which opens the plant document.
- **A plant open.** The view names the scene ("Scene:" and its name) and has the **Scene** list: **Empty floor**, the scenes that ship with ZPLC and the scenes of your project. While you edit a scene, choosing another one is refused with "Finish editing the scene first".
- **The parts.** While a scene is being edited, the view holds the catalogue and the parts of the scene: **Filter parts**, **Part to add**, **Add part**, and a row for each part with **Duplicate** and **Delete**. While no scene is being edited it says "Edit the scene to add parts from the catalogue."
- **Signals of the scene.** A table with two columns. **Signal** has the name and, under it, the type and the direction (Command or Sensor); **Binding** has the variable. A binding is a mark and words, never a colour alone: "○ Not bound", "● Bound to BeltToSensor.Run", or "⚠ Type mismatch" with the type of the variable and the type of the signal.

## Add a plant to a project

In the **Project** activity, the navigator has a **Plant** group. While the project has no scene, the group offers **Add a plant**:

1. Choose **Add a plant**.
2. In **Starting template**, choose **Empty floor** or one of the shipped scenes.
3. Type a **Scene name** and choose **Add**. A name that the project already uses is refused, and the dialog says so.

ZPLC saves the scene in the `scenes` folder of the project, as `<name>.scene.json` with its plant map next to it when the template has one, and opens it in the plant document. Once the project has a scene, the **Plant** group lists `scene.json` and each saved scene, then **Plant map**.

## The plant map editor

The plant map is what binds each signal of the scene to a variable of your program. Open it with **Plant map** in the **Plant** group, or with **Open the plant map** (Project menu and command palette). It opens as a tab of the editor area, titled **Plant map**.

{/* capture-pending: screens/plant-map-editor-en.png (U3-D2) */}

- **No plant yet.** The tab says "This project has no plant yet" and offers **Add a plant**.
- **A map that cannot be read.** When the file is cut short, has a key that ZPLC does not know or comes from a newer version, the plant map and the plant document say so and name the file. Its bindings are not shown, and no save writes over it: correct the file, or delete it to start a new map. The scene can still be edited and saved.
- **Problems of the plant map.** Each signal that is not bound, or that is bound to a variable of another type, is listed: "BeltToSensor.Run is not bound to a program variable". Activating a problem moves the focus to the row of its signal. The same problems are in the **Problems** tab, under **Plant**. A binding to a variable that the program does not have, or of another type, is listed and counted there after a Build too, with the plant map editor closed.
- **Binding.** In the row of a signal, type the program point, written `Program.Variable`, and press **Bind**; **Unbind** removes it. ZPLC never binds a signal by guessing from a name.
- **Create declarations.** Writes the declarations of the signals into the program open in the editor, in its language: the names and the types, never an address. When no program is open, choose the language in **Language of the program**; the declarations are then copied, and ZPLC says so, for you to paste. When every variable is already there, ZPLC says so and adds nothing.
- **Save the plant map.** Writes the bindings next to the scene and says "Plant map saved." It is offered for the scene of the project and for its saved scenes while the scene is not being edited; while you edit, the plant map is saved with the scene.

## The card of a device

In the 3D view, almost every device carries a plate with its name in the scene, such as `EyeFar`. Point at any device to see its card, with its name, beside it. The card says what the device is in a real plant and, for each of its signals, the variable of the program that the plant map binds, its address, whether it is an input or an output of the program, and its value now. A command that the program has not written yet reads "Not read yet", and an address appears once the program is built.

- **Pointer.** A click keeps the card open until you click another device, click the floor or press Escape.
- **Keyboard.** With the view focused, **Enter** goes to the next device and **Shift+Enter** to the one before; a screen reader says the card. **Page Down** and **Page Up** read a card that is longer than the view, and **Escape** closes it.

The state of a device is also on the device itself. The light on a sensor is lit while it detects. A belt that runs shows it in its band, in the joint of the band and in the fan of its motor; with reduced motion or high contrast it carries still arrow heads instead. The rollers of a conveyor that runs turn, and the key in each shows it. A diffuse optical sensor sends out a beam of light and detects the item that sends part of it back: the view draws the beam, dashed while it meets nothing, and the red spot on the item that it meets.

## The Inspector for a part

While you edit a scene, selecting a part shows **Plant part** in the Inspector, with its **Part settings**: **Name**, **Position X (m)**, **Position Z (m)**, **Rotation (degrees)** and one field for each setting of the part. This is the one section of the Inspector that you can edit; everything else in it is read-only. A value outside its range is refused at its field and the scene keeps its last good value. While the plant runs, the form is disabled and says why: "The scene can only be edited while the plant is stopped. Stop the plant to edit it."

## The Edit menu

Four commands of the **Edit** menu, also in the command palette, act on the plant:

- **Edit the plant** starts editing the scene shown in the plant document, as **Edit scene** of the **Plant tools** toolbar does.
- **Finish editing the plant** ends it and rebuilds the plant from the edited scene, as **Done editing** does.
- **Undo** and **Redo** step through the edits of the scene while the plant document or the plant map editor is the active document and a scene is being edited; while the plant runs they change nothing and say why. In a text field, a code editor or a diagram they are that place's own; in a field of the plant (the plant map, the form of a part) they are the field's own only while it holds typing not yet applied, and then they take back the last edit of the scene, a binding included.

## Inputs that the plant sets

While a [scene](./scenes.md) runs with your program, the inputs that its sensors drive belong to the plant. In the [Live I/O faceplate](../learn/faceplate.md) and in the Watch table such an input says **From the plant**, with the hint "The plant sets this input. Force it to set it yourself." In the faceplate, its controls stay locked until you force it.

The inputs of a [live plant](./live-plants.md) are neither marked nor locked. A value that you set there stays until that sensor of the plant changes.

## Feed a board from the plant

Plant I/O mode, where the plant feeds the inputs of a connected board, is an action that a person takes, every session, from the plant document or the Online menu. See [Plant I/O mode](./io-mode.md).

## Evidence

Evidence level: host. `PlantActivityView.test.tsx`, `PlantMapEditor.test.tsx`, `plantGroup.test.ts`, `PlantPartInspector.dom.test.tsx`, `Faceplate.test.tsx`, `PlantCanvas.test.tsx` and `deviceCard.test.ts` under `packages/zplc-ide/src` render these views and check their controls and their text. No frame rate, latency or time to complete a task is measured for them.
