// drawing.js - Handles Konva drawing logic and events

import * as state from './state.js';
import * as config from './config.js';
import * as utils from './utils.js';
import { createGroupAndTransformer, updateDimLabelVisuals } from './transformer.js';
import { generateBOM } from './bom.js';

// Preview elements
let previewLine, alignmentGuide, snapCircle, previewLabel, labelTag, labelText;
let stairPreviewShape = null; // Konva.Group for stair preview container

// Drag differentiation variables
let isDraggingStage = false;
let startDragPos = null;
let clickStartTime = 0;
const CLICK_THRESHOLD_MS = 200;
const CLICK_THRESHOLD_PX = 3;

// NOTE: createStairVisuals function has been removed. Logic moved inline.

export function initializeDrawing() {
    if (!state.layer || !state.stage) { console.error("initializeDrawing: Layer or Stage not ready!"); return;}
    console.log("Initializing Drawing elements...");
    // Ensure preview elements are created
    previewLine = new Konva.Line({ stroke: 'gray', strokeWidth: 2, dash: [4, 4], lineCap: 'round', listening: false, name:'previewLine' });
    alignmentGuide = new Konva.Line({ stroke: 'gray', strokeWidth: 1, dash: [4, 2], visible: false, listening: false, name: 'alignmentGuide' });
    snapCircle = new Konva.Circle({ radius: 6, fill: 'green', visible: false, listening: false, name: 'snapCircle' });
    previewLabel = new Konva.Label({ visible: false, listening: false, name: 'previewLabel' });
    labelTag = new Konva.Tag({ fill: 'rgba(255, 255, 255, 0.8)', stroke: 'black', strokeWidth: 0.5, cornerRadius: 4 });
    labelText = new Konva.Text({ fontSize: 12, padding: 4, fill: 'black' });
    previewLabel.add(labelTag); previewLabel.add(labelText);

    // Add preview elements to layer
    state.layer.add(previewLine, previewLabel, alignmentGuide, snapCircle);
    console.log("Preview elements added to layer.");

    attachStageListeners();

    // Listener to deselect stair/transformer when clicking background
    state.stage.on('click tap', function (e) {
        const timeDiff = Date.now() - clickStartTime;
        // Check if it was likely a drag ending on the background
        const clientX = e.evt.clientX ?? e.evt.touches?.[0]?.clientX;
        const clientY = e.evt.clientY ?? e.evt.touches?.[0]?.clientY;
        let dist = 0;
        if (startDragPos && clientX !== undefined && clientY !== undefined) {
             dist = Math.hypot(clientX - startDragPos.x, clientY - startDragPos.y);
        }

        if (timeDiff > CLICK_THRESHOLD_MS || dist > CLICK_THRESHOLD_PX) {
            // console.log("Background click ignored (likely drag end)");
            return;
        }

        if (e.target === state.stage) {
            console.log("Background clicked");
            let redrawNeeded = false;
            if (state.selectedStairGroup) {
                state.setSelectedStairGroup(null); redrawNeeded = true;
            }
            if (state.transformer && state.transformer.nodes().length > 0) {
                 state.transformer.nodes([]); redrawNeeded = true;
            }
            if(redrawNeeded && state.layer) state.layer.batchDraw();
        }
    });
}


function attachStageListeners() {
    if (!state.stage) { console.error("attachStageListeners: Stage not ready!"); return; }
    state.stage.off('mousemove touchmove mousedown touchstart mouseup touchend click tap contextmenu'); // Clear all relevant listeners
    state.stage.on('mousemove touchmove', handleMouseMove);
    state.stage.on('mousedown touchstart', handleMouseDown);
    state.stage.on('mouseup touchend', handleMouseUp);
    // Click/Tap listener added in initializeDrawing for background clicks
    state.stage.on('contextmenu', (e) => e.evt.preventDefault()); // Prevent right-click menu
    console.log("Drawing listeners attached to stage.");
}


function handleMouseDown(e) {
    if (!state.stage || !state.layer) return;
    const pos = state.stage.getPointerPosition();
    if (!pos) return;

    clickStartTime = Date.now();
     // Use clientX/Y which works for both mouse and touch
     const clientX = e.evt.clientX ?? e.evt.touches?.[0]?.clientX;
     const clientY = e.evt.clientY ?? e.evt.touches?.[0]?.clientY;
     if (clientX === undefined || clientY === undefined) {
         console.warn("Could not get client coordinates on mouse/touch down");
         startDragPos = null; // Cannot check distance later
     } else {
         startDragPos = {x: clientX, y: clientY};
     }


    const target = e.target;
    const targetParent = target.getParent();
    // Check if clicking on interactive elements
    if (targetParent instanceof Konva.Transformer ||
        target.hasName('railingShape') || targetParent?.hasName('railingShape') ||
        // Updated check for stair elements:
        target.hasName('stairOutline') || targetParent?.hasName('stairOutline') ||
        target.hasName('stairVisuals') || targetParent?.hasName('stairVisuals') ||
        target.hasName('stairGroup') || targetParent?.hasName('stairGroup') ||
        target.hasName('deleteButton') || targetParent?.hasName('deleteButton'))
    {
         // console.log("MouseDown on interactive element, preventing drag start.");
         isDraggingStage = false;
         return;
    }

    isDraggingStage = true;
    // console.log("MouseDown on background, potentially starting stage drag.");
}

function handleMouseUp(e) {
    if (!state.stage || !state.layer) return;
    const endPos = state.stage.getPointerPosition(); // Konva position
    if (!endPos) return; // Need Konva position for placement

    const clientX = e.evt.clientX ?? e.evt.changedTouches?.[0]?.clientX;
    const clientY = e.evt.clientY ?? e.evt.changedTouches?.[0]?.clientY;

    let dist = 0;
    if (startDragPos && clientX !== undefined && clientY !== undefined) {
        dist = Math.hypot(clientX - startDragPos.x, clientY - startDragPos.y);
    } else if (startDragPos) {
        console.warn("Could not get client coordinates for distance check on mouse/touch up");
        dist = CLICK_THRESHOLD_PX + 1; // Force it to be considered a drag
    }

    const timeDiff = Date.now() - clickStartTime;
    const wasClick = timeDiff < CLICK_THRESHOLD_MS && dist < CLICK_THRESHOLD_PX;

    // console.log(`handleMouseUp: wasClick=${wasClick} (time=${timeDiff}ms, dist=${dist.toFixed(1)}px), isDraggingStage=${isDraggingStage}, isDrawing=${state.isDrawing}, stairModeActive=${state.stairModeActive}`);

    const dragJustEnded = isDraggingStage;
    isDraggingStage = false; // Reset drag flag FIRST
    startDragPos = null; // Reset start position

    if (!wasClick) {
        // console.log("MouseUp detected drag, ignoring click actions.");
        if (dragJustEnded && state.layer) state.layer.batchDraw();
        return;
    }

    // --- Handle Click Actions ---
    const target = e.target;
    const targetParent = target.getParent();
    // Updated check for stair elements:
    if (targetParent instanceof Konva.Transformer ||
        target.hasName('railingShape') ||
        target.hasName('stairOutline') || targetParent?.hasName('stairOutline') ||
        target.hasName('stairVisuals') || targetParent?.hasName('stairVisuals') ||
        target.hasName('stairGroup') || targetParent?.hasName('stairGroup') ||
        target.hasName('deleteButton') || targetParent?.hasName('deleteButton'))
    {
        // console.log(`MouseUp click on interactive element [${target.name() || target.constructor.name}], action handled elsewhere.`);
        return;
    }

     // Add Logging for Stair Placement
     console.log(`Click detected. stairModeActive=${state.stairModeActive}, previewVisible=${stairPreviewShape?.visible()}`);

     // Handle Stair Placement Click
     if (state.stairModeActive) {
         const previewWasVisible = stairPreviewShape?.visible();
         console.log(`handleMouseUp: Processing potential stair placement click. Preview visible now? ${previewWasVisible}`);
         if (previewWasVisible) {
            console.log("Calling placeStair...");
            placeStair(endPos); // Use Konva position
         } else {
             console.log("Stair placement click ignored, preview not visible/active.");
         }
         return;
     }

     // Handle Normal Drawing Click
     if (state.isDrawing) {
          console.log("handleMouseUp: Processing drawing click at:", endPos);
          addDrawingPoint(endPos); // Use Konva position
          return;
     }

     console.log("MouseUp click on stage background, no drawing/stair action.");
}


function handleMouseMove(e) {
    // Prevent scroll on touch devices during preview/drag
    if (e.evt.cancelable && (state.stairModeActive || state.isDrawing || isDraggingStage)) {
         e.evt.preventDefault();
    }

    if (!state.stage) return;
    const pos = state.stage.getPointerPosition();
    if (!pos) return;

    // if (isDraggingStage && startDragPos) { /* ... custom stage drag ... */ return; }

    let redrawNeeded = false;

    if (state.stairModeActive) {
        // --- Stair Preview Logic (MODIFIED) ---
        // Hide non-stair previews
        if (previewLine?.visible()) { previewLine.visible(false); redrawNeeded = true; }
        if (previewLabel?.visible()) { previewLabel.visible(false); redrawNeeded = true; }
        if (alignmentGuide?.visible()) { alignmentGuide.visible(false); redrawNeeded = true; }
        if (snapCircle?.visible()) { snapCircle.visible(false); redrawNeeded = true; }

        let closestDist = Infinity;
        let closestSegmentData = null;
        state.segments.forEach(segData => {
            if (segData.isStair || segData.length < 1) return;
            const dist = utils.pointToLineDistance(pos, segData.start, segData.end);
            if (dist < closestDist) { closestDist = dist; closestSegmentData = segData; }
        });

        if (closestSegmentData && closestDist < 50) { // Threshold
            // Calculate geometry
            const dx = closestSegmentData.end.x - closestSegmentData.start.x; const dy = closestSegmentData.end.y - closestSegmentData.start.y;
            const projPoint = utils.projectPointOnLine(pos, closestSegmentData.start, closestSegmentData.end);
            const lineAngleRad = Math.atan2(dy, dx); const snapRadians = (15 * Math.PI) / 180;
            const snappedAngleRad = Math.round(lineAngleRad / snapRadians) * snapRadians;
            const rotatedPerpX = -Math.sin(snappedAngleRad); const rotatedPerpY = Math.cos(snappedAngleRad);
            const mouseDirection = (pos.x - projPoint.x) * rotatedPerpX + (pos.y - projPoint.y) * rotatedPerpY;
            const isMouseAboveLine = mouseDirection > 0;
            const directionMultiplier = (state.stairParams.direction === 'up') ? (isMouseAboveLine ? -1 : 1) : (isMouseAboveLine ? 1 : -1);
            const { run, quantity, width } = state.stairParams;
            const stairPixelWidth = width * config.PIXELS_PER_INCH;
            const stairPixelLength = run * quantity * config.PIXELS_PER_INCH;

            // --- Start NEW Preview Logic ---
            // Ensure stairPreviewShape is a Group
            if (!stairPreviewShape) {
                 console.log("Creating stairPreviewShape Group container");
                stairPreviewShape = new Konva.Group({
                    listening: false,
                    opacity: 0.7, // Apply opacity to the group
                    name: 'stairPreviewContainer'
                });
                state.layer.add(stairPreviewShape);
            }

            // Update position and rotation ALWAYS
            stairPreviewShape.position(projPoint);
            stairPreviewShape.rotation(snappedAngleRad * (180 / Math.PI));

            // Always clear previous visuals inside the group
            stairPreviewShape.destroyChildren();

            // --- Draw Preview Visuals Directly Here ---

            // 1. Outline Rectangle (dashed)
            const outlinePoints = [
                -stairPixelWidth / 2, 0,
                 stairPixelWidth / 2, 0,
                 stairPixelWidth / 2, stairPixelLength * directionMultiplier,
                -stairPixelWidth / 2, stairPixelLength * directionMultiplier,
            ];
            const outline = new Konva.Line({
                points: outlinePoints, stroke: 'black', strokeWidth: 2, closed: true,
                dash: [5, 5], // Dashed for preview
                name: 'stairOutlinePreview'
            });
            stairPreviewShape.add(outline);

            // 2. Tread Lines (dashed)
            const treadRunPixels = (run * config.PIXELS_PER_INCH);
            if (quantity > 1 && treadRunPixels > 0) {
                for (let i = 1; i < quantity; i++) {
                    const treadY = i * treadRunPixels * directionMultiplier;
                    const treadLine = new Konva.Line({
                        points: [-stairPixelWidth / 2, treadY, stairPixelWidth / 2, treadY],
                        stroke: 'grey', strokeWidth: 1,
                        dash: [5, 5], // Dashed for preview
                        name: 'treadLinePreview'
                    });
                    stairPreviewShape.add(treadLine);
                }
            }

            // 3. Direction Text with Arrow (Preview)
            const direction = state.stairParams.direction;
            // *** Use "Up ->" / "Down ->" ***
            const directionTextString = direction === 'down' ? 'Down →' : 'Up →';
            const indicatorMidY = (stairPixelLength * directionMultiplier) / 2; // Midpoint along the length

            const indicatorText = new Konva.Text({
                text: directionTextString,
                x: 0, // Center horizontally
                y: indicatorMidY, // Center vertically
                fontSize: 12,
                fill: 'black',
                align: 'center',
                verticalAlign: 'middle',
                name: 'directionTextPreview'
                // Opacity handled by parent group 'stairPreviewShape'
            });

            // Center the text block using offset
            indicatorText.offsetX(indicatorText.width() / 2);
            indicatorText.offsetY(indicatorText.height() / 2);
            // NO EXPLICIT ROTATION - Inherits from parent stairPreviewShape

            stairPreviewShape.add(indicatorText);
            // --- End Drawing Preview Visuals ---


            // Ensure container is visible
            if (!stairPreviewShape.visible()) {
                 stairPreviewShape.visible(true);
                 redrawNeeded = true;
             } else {
                 // Content changed, needs redraw even if already visible
                 redrawNeeded = true;
             }
            // --- End NEW Preview Logic ---

        } else { // Mouse not close
            if (stairPreviewShape && stairPreviewShape.visible()) {
                stairPreviewShape.visible(false); redrawNeeded = true;
            }
        }

    } else if (state.isDrawing && state.points.length >= 1) {
        // --- Standard Drawing Preview Logic ---
        if (stairPreviewShape && stairPreviewShape.visible()) { stairPreviewShape.visible(false); redrawNeeded = true; }
        // ... (rest of drawing preview logic remains the same) ...
        const start = state.points[state.points.length - 1];
        let end = utils.snapToAngle(start, pos);
        const first = state.points[0];
        const distToFirst = Math.hypot(pos.x - first.x, pos.y - first.y);
        const shouldSnapToStart = state.points.length > 1 && distToFirst < config.CLOSE_SNAP_THRESHOLD;
        let snapToX = false; let snapToY = false;
        if (state.points.length > 0) {
            if (Math.abs(pos.x - first.x) < config.SNAP_THRESHOLD) { end.x = first.x; snapToX = true; }
            if (Math.abs(pos.y - first.y) < config.SNAP_THRESHOLD) { end.y = first.y; snapToY = true; }
        }
        if (shouldSnapToStart) {
            end = { x: first.x, y: first.y };
            if (!snapCircle.visible()) { snapCircle.position(first).visible(true); redrawNeeded = true; }
            if (alignmentGuide.visible()) { alignmentGuide.visible(false); redrawNeeded = true; }
        } else {
            if (snapCircle.visible()) { snapCircle.visible(false); redrawNeeded = true; }
            if (snapToX || snapToY) {
                let guidePoints = snapToX ? [first.x, first.y, first.x, pos.y] : [first.x, first.y, pos.x, first.y];
                alignmentGuide.points(guidePoints);
                if (!alignmentGuide.visible()) { alignmentGuide.visible(true); redrawNeeded = true; }
            } else {
                if (alignmentGuide.visible()) { alignmentGuide.visible(false); redrawNeeded = true; }
            }
        }
        previewLine.points([start.x, start.y, end.x, end.y]);
        if(!previewLine.visible()) { previewLine.visible(true); redrawNeeded = true; }
        const dx = end.x - start.x; const dy = end.y - start.y;
        const lengthPixels = Math.sqrt(dx * dx + dy * dy);
        const dimension = utils.formatInchesToFeetAndInches(lengthPixels);
        const angleDegrees = Math.round(utils.getLineAngleDegrees(start, end));
        const angleText = lengthPixels > 1 ? ` | ${angleDegrees}°` : '';
        labelText.text(`${dimension}${angleText}`);
        const midX = (start.x + end.x) / 2; const midY = (start.y + end.y) / 2;
        previewLabel.position({ x: midX + 5, y: midY - 15 });
        const labelShouldBeVisible = lengthPixels > 1;
        if (previewLabel.visible() !== labelShouldBeVisible) {
            previewLabel.visible(labelShouldBeVisible); redrawNeeded = true;
        }

    } else {
        // --- Hide all previews ---
        if (previewLine?.visible()) { previewLine.visible(false); redrawNeeded = true; }
        if (previewLabel?.visible()) { previewLabel.visible(false); redrawNeeded = true; }
        if (alignmentGuide?.visible()) { alignmentGuide.visible(false); redrawNeeded = true; }
        if (snapCircle?.visible()) { snapCircle.visible(false); redrawNeeded = true; }
        if (stairPreviewShape && stairPreviewShape.visible()) { stairPreviewShape.visible(false); redrawNeeded = true; }
        if (state.stage?.container()) state.stage.container().style.cursor = 'default';
    }

    if (redrawNeeded && state.layer) {
        // console.log("Batch drawing layer in handleMouseMove"); // Optional
        state.layer.batchDraw();
    }
 }


function addDrawingPoint(pos) {
     if (!state.isDrawing) return;
     if (!state.layer) return;
     // console.log("addDrawingPoint: Position:", pos);

    if (state.points.length === 0) {
        state.addPoint({ x: pos.x, y: pos.y });
        const startMarker = new Konva.Circle({ x: pos.x, y: pos.y, radius: 3, fill: 'black', name: 'startMarker' });
        state.layer.add(startMarker);
        state.layer.draw();
        return;
    }

    const start = state.points[state.points.length - 1];
    let end = utils.snapToAngle(start, pos);
    const first = state.points[0];

    if (state.points.length > 0) {
         if (Math.abs(pos.x - first.x) < config.SNAP_THRESHOLD) { end.x = first.x; }
         if (Math.abs(pos.y - first.y) < config.SNAP_THRESHOLD) { end.y = first.y; }
     }
    const distToFirst = Math.hypot(end.x - first.x, end.y - first.y);
    const isClosing = state.points.length > 1 && distToFirst < config.CLOSE_SNAP_THRESHOLD;

    if (isClosing) {
        end = first; state.setIsClosed(true); state.setIsDrawing(false);
        if (snapCircle) snapCircle.visible(false);
        if (alignmentGuide) alignmentGuide.visible(false);
        if (previewLine) previewLine.visible(false);
        if (previewLabel) previewLabel.visible(false);
    }

    if (Math.hypot(end.x - start.x, end.y - start.y) < 1) {
        console.log("addDrawingPoint: Skipping zero-length segment.");
        if (isClosing) {
             if (state.isClosed) { createGroupAndTransformer(); generateBOM(); }
             if (state.layer) state.layer.batchDraw();
        }
        return;
    }

    // --- Create Line, Label, and Segment Data ---
     let line;
    try {
        line = new Konva.Line({ points: [start.x, start.y, end.x, end.y], stroke: 'black', strokeWidth: 3, lineCap: 'round', name: 'segment', strokeScaleEnabled: false });
        state.addDrawnLine(line);
        if (!isClosing) state.layer.add(line); // Add to layer now if not closing
    } catch (error) { console.error("Error creating line:", error); return; }

    const lengthPixelsFinal = Math.hypot(end.x - start.x, end.y - start.y);
    const segmentData = { start: {...start}, end: {...end}, length: lengthPixelsFinal, isStair: false, konvaLine: line };
    state.addSegment(segmentData);

    if (!isClosing) state.addPoint(end);

    // --- Create Label ---
    try {
        const dimensionLabel = createDimensionLabel(start, end, lengthPixelsFinal);
        segmentData.konvaLabel = dimensionLabel;
        state.addDimensionLabel(dimensionLabel);
        // Add label to layer ALWAYS, move to top immediately
        state.layer.add(dimensionLabel);
        dimensionLabel.moveToTop();
        // console.log("addDrawingPoint: Added label reference and moved to top.");
        // console.log("Label position:", dimensionLabel.absolutePosition(), "Visible:", dimensionLabel.visible());
    } catch(error) { console.error("addDrawingPoint: Error creating/adding label:", error); }

    // --- Finalize Click ---
    if (state.isClosed) {
        createGroupAndTransformer();
        generateBOM();
    }

    if(state.layer) state.layer.batchDraw(); // Ensure redraw
}


function createDimensionLabel(start, end, lengthPixels) {
     const dimensionText = utils.formatInchesToFeetAndInches(lengthPixels);
     let lineAngleDeg = utils.getLineAngleDegrees(start, end);
     let initialRotation = lineAngleDeg;
     const isVertical = Math.abs(end.x - start.x) < 0.1;

     if (isVertical) initialRotation = -90;
     else if (Math.abs(lineAngleDeg) > 95) initialRotation += 180;

     const midPoint = utils.getMidpoint(start, end);
     const labelTagInstance = new Konva.Tag({ fill: 'white', stroke: 'white', strokeWidth: 1, cornerRadius: 2 });
     const labelTextInstance = new Konva.Text({ text: dimensionText, fontSize: 10, padding: 2, fill: 'black' });
     const dimensionLabel = new Konva.Label({
         x: midPoint.x, y: midPoint.y,
         rotation: initialRotation, name: 'dimensionLabel', listening: false
     });
     dimensionLabel.add(labelTagInstance); dimensionLabel.add(labelTextInstance);
     dimensionLabel.offset({ x: dimensionLabel.width() / 2, y: dimensionLabel.height() / 2 });
     dimensionLabel.startPointRef = start; dimensionLabel.endPointRef = end;
     return dimensionLabel;
}


function placeStair(pos) {
     if (!state.layer || !stairPreviewShape?.visible()) {
          console.log("placeStair aborted: layer missing or preview not visible");
          return;
     }

     let closestDist = Infinity;
     let segmentToSplitData = null;
     let segmentToSplitIndex = -1;
     state.segments.forEach((segData, index) => {
          if (segData.isStair || segData.length < 1) return;
          const dist = utils.pointToLineDistance(pos, segData.start, segData.end);
          if (dist < closestDist) { closestDist = dist; segmentToSplitData = segData; segmentToSplitIndex = index; }
     });
     if (!segmentToSplitData || closestDist >= 50) {
         console.warn("Stair placement click too far from any segment.");
         if (stairPreviewShape) stairPreviewShape.visible(false);
         if (state.layer) state.layer.batchDraw();
         return;
     }

     console.log("Placing stairs on segment:", segmentToSplitData);

     // --- Calculate Placement Geometry ---
     const dx = segmentToSplitData.end.x - segmentToSplitData.start.x; const dy = segmentToSplitData.end.y - segmentToSplitData.start.y;
     const projPoint = utils.projectPointOnLine(pos, segmentToSplitData.start, segmentToSplitData.end);
     const lineAngleRad = Math.atan2(dy, dx); const snapRadians = (15 * Math.PI) / 180;
     const snappedAngleRad = Math.round(lineAngleRad / snapRadians) * snapRadians;
     const snappedAngleDeg = snappedAngleRad * (180 / Math.PI);

     // --- Determine placement side and direction multiplier ---
     const rotatedPerpX = -Math.sin(snappedAngleRad); const rotatedPerpY = Math.cos(snappedAngleRad);
     const mouseDirection = (pos.x - projPoint.x) * rotatedPerpX + (pos.y - projPoint.y) * rotatedPerpY;
     const isMouseAboveLine = mouseDirection > 0;
     const directionMultiplier = (state.stairParams.direction === 'up') ? (isMouseAboveLine ? -1 : 1) : (isMouseAboveLine ? 1 : -1);

     // --- Get Stair Parameters & Calculate Dimensions (MODIFIED) ---
     const { run, quantity, width, direction } = state.stairParams; // Added 'direction' here
     const stairPixelWidth = width * config.PIXELS_PER_INCH;
     const stairPixelLength = run * quantity * config.PIXELS_PER_INCH;

     const originalLine = segmentToSplitData.konvaLine;
     const originalLabel = segmentToSplitData.konvaLabel;

     // --- Create the Main Stair Group ---
     const stairGroup = new Konva.Group({
         x: projPoint.x, y: projPoint.y, rotation: snappedAngleDeg, draggable: true, name: 'stairGroup',
         stairParams: { ...state.stairParams }, stairDirectionMultiplier: directionMultiplier,
         originalSegmentStart: { ...segmentToSplitData.start }, originalSegmentEnd: { ...segmentToSplitData.end }
     });

     // --- Create and Add Stair Visuals Directly to stairGroup (MODIFIED) ---
     const visualsGroup = new Konva.Group({ name: 'stairVisuals', listening: true }); // Make visuals group listen for selection highlight later
     stairGroup.add(visualsGroup); // Add a sub-group for easier selection/highlighting

     // 1. Outline Rectangle (Solid)
     const outlinePoints = [
         -stairPixelWidth / 2, 0,
          stairPixelWidth / 2, 0,
          stairPixelWidth / 2, stairPixelLength * directionMultiplier,
         -stairPixelWidth / 2, stairPixelLength * directionMultiplier,
     ];
     const outline = new Konva.Line({
         points: outlinePoints, stroke: 'black', strokeWidth: 2, closed: true,
         name: 'stairOutline' // Name for highlighting
     });
     visualsGroup.add(outline); // Add to visualsGroup

     // 2. Tread Lines (Solid)
     const treadRunPixels = (run * config.PIXELS_PER_INCH);
     if (quantity > 1 && treadRunPixels > 0) {
         for (let i = 1; i < quantity; i++) {
             const treadY = i * treadRunPixels * directionMultiplier;
             const treadLine = new Konva.Line({
                 points: [-stairPixelWidth / 2, treadY, stairPixelWidth / 2, treadY],
                 stroke: 'grey', strokeWidth: 1,
                 name: 'treadLine'
             });
             visualsGroup.add(treadLine); // Add to visualsGroup
         }
     }

     // 3. Direction Text with Arrow (Solid) -- START MODIFIED SECTION --
     // Note: 'direction' was already destructured from state.stairParams earlier in placeStair
      // *** Use "Up ->" / "Down ->" ***
     const directionTextString = direction === 'down' ? 'Down →' : 'Up →';
     const indicatorMidY = (stairPixelLength * directionMultiplier) / 2; // Midpoint along the length

     const indicatorText = new Konva.Text({
         text: directionTextString,
         x: 0, // Center horizontally
         y: indicatorMidY, // Center vertically
         fontSize: 12, // Slightly larger font?
         fill: 'black',
         align: 'center',
         verticalAlign: 'middle',
         name: 'directionText'
     });

     // Center the text block using offset
     indicatorText.offsetX(indicatorText.width() / 2);
     indicatorText.offsetY(indicatorText.height() / 2);
      // Text rotation is inherited from parent stairGroup

     visualsGroup.add(indicatorText); // Add text directly to visuals group
    // --- END MODIFIED SECTION ---
    // --- End Adding Stair Visuals ---


     // --- Create and Add Delete Button (MODIFIED for relative positioning) ---
     const visualsBounds = visualsGroup.getClientRect({ relativeTo: stairGroup }); // Get bounds relative to parent stairGroup
     const deleteButtonSize = 16; const deleteButtonOffset = 8;
     const deleteButton = new Konva.Label({
         x: visualsBounds.x + visualsBounds.width + deleteButtonOffset, // Position relative to visuals
         y: visualsBounds.y - deleteButtonOffset,
         rotation: -snappedAngleDeg, // Counter stairGroup rotation
         opacity: 1, visible: false, name: 'deleteButton'
     });
     deleteButton.add(new Konva.Tag({ fill: '#ff4444', cornerRadius: deleteButtonSize / 2 }));
     deleteButton.add(new Konva.Text({ text: 'X', fontSize: 12, fontStyle: 'bold', fill: 'white', padding: 2, width: deleteButtonSize, height: deleteButtonSize, align: 'center', verticalAlign: 'middle' }));
     deleteButton.offset({ x: deleteButtonSize / 2, y: deleteButtonSize / 2 });
     deleteButton.on('click tap', (e) => { e.cancelBubble = true; handleDeleteStair(stairGroup); });
     stairGroup.add(deleteButton); // Add delete button to the main stairGroup

     // Make the main group clickable for selection
     stairGroup.on('click tap', (e) => { e.cancelBubble = true; state.setSelectedStairGroup(stairGroup); });
     state.layer.add(stairGroup);

     // --- Split the Original Segment ---
     if (originalLine) { const i = state.drawnLines.indexOf(originalLine); if (i > -1) state.drawnLines.splice(i, 1); originalLine.destroy(); }
     if (originalLabel) { const i = state.dimensionLabels.indexOf(originalLabel); if (i > -1) state.dimensionLabels.splice(i, 1); originalLabel.destroy(); }
     if (segmentToSplitIndex !== -1) state.segments.splice(segmentToSplitIndex, 1);
     else { console.error("Segment data index invalid!"); stairGroup.destroy(); return; }

     // Calculate split points
     const unitX = Math.cos(snappedAngleRad); const unitY = Math.sin(snappedAngleRad);
     const startLineEndPoint = { x: projPoint.x - (unitX * stairPixelWidth / 2), y: projPoint.y - (unitY * stairPixelWidth / 2) };
     const endLineStartPoint = { x: projPoint.x + (unitX * stairPixelWidth / 2), y: projPoint.y + (unitY * stairPixelWidth / 2) };

     // --- Create New Adjacent Segments ---
     let startSegmentData, endSegmentData;
     const segmentsToAdd = [];
     const startDist = Math.hypot(startLineEndPoint.x - segmentToSplitData.start.x, startLineEndPoint.y - segmentToSplitData.start.y);
     if (startDist > 1) { /* ... create start segment ... */
        const startLine = new Konva.Line({ points: [segmentToSplitData.start.x, segmentToSplitData.start.y, startLineEndPoint.x, startLineEndPoint.y], stroke: 'black', strokeWidth: 3, name: 'segment', strokeScaleEnabled: false });
        const startLabel = createDimensionLabel(segmentToSplitData.start, startLineEndPoint, startDist);
        startSegmentData = { start: { ...segmentToSplitData.start }, end: { ...startLineEndPoint }, length: startDist, isStair: false, konvaLine: startLine, konvaLabel: startLabel };
        segmentsToAdd.push(startSegmentData); state.addDrawnLine(startLine); state.addDimensionLabel(startLabel);
     } else { startSegmentData = null; }
     const endDist = Math.hypot(segmentToSplitData.end.x - endLineStartPoint.x, segmentToSplitData.end.y - endLineStartPoint.y);
     if (endDist > 1) { /* ... create end segment ... */
        const endLine = new Konva.Line({ points: [endLineStartPoint.x, endLineStartPoint.y, segmentToSplitData.end.x, segmentToSplitData.end.y], stroke: 'black', strokeWidth: 3, name: 'segment', strokeScaleEnabled: false });
        const endLabel = createDimensionLabel(endLineStartPoint, segmentToSplitData.end, endDist);
        endSegmentData = { start: { ...endLineStartPoint }, end: { ...segmentToSplitData.end }, length: endDist, isStair: false, konvaLine: endLine, konvaLabel: endLabel };
        segmentsToAdd.push(endSegmentData); state.addDrawnLine(endLine); state.addDimensionLabel(endLabel);
     } else { endSegmentData = null; }

     // --- Update State and Attach References ---
     if (segmentToSplitIndex !== -1) state.segments.splice(segmentToSplitIndex, 0, ...segmentsToAdd);
     else state.segments.push(...segmentsToAdd);
     segmentsToAdd.forEach(seg => {
         if (seg.konvaLine) { if (state.railingGroup) state.railingGroup.add(seg.konvaLine); else state.layer.add(seg.konvaLine); }
         if (seg.konvaLabel) { state.layer.add(seg.konvaLabel); seg.konvaLabel.moveToTop(); }
      });
     stairGroup.startSegmentDataRef = startSegmentData; stairGroup.endSegmentDataRef = endSegmentData;

     // --- Set Drag Behavior ---
     stairGroup.dragBoundFunc(function(pos) { return utils.projectPointOnLine(pos, this.originalSegmentStart, this.originalSegmentEnd); });
     stairGroup.on('dragmove', function() { handleStairDragMove(this); });
     stairGroup.on('dragend', function() { generateBOM(); });

     // --- Finalize Stair Placement ---
     state.setStairModeActive(false);
     if (!state.isClosed) state.setIsDrawing(true);
     else if (state.transformer && state.railingGroup) state.transformer.nodes([state.railingGroup]).forceUpdate();
     if (state.stage?.container()) state.stage.container().style.cursor = 'default';
     if (stairPreviewShape) stairPreviewShape.visible(false); // Hide preview after placement

     generateBOM();
     updateDimLabelVisuals();
     if(state.layer) state.layer.draw(); // Use draw instead of batchDraw after major changes
     console.log("Stair placement complete.");
 }


function handleStairDragMove(stairGroup) {
     const projPoint = stairGroup.position();
     const snappedAngleRad = stairGroup.rotation() * (Math.PI / 180);
     const { width } = stairGroup.stairParams;
     const stairPixelWidth = width * config.PIXELS_PER_INCH;
     const startSegmentData = stairGroup.startSegmentDataRef; const endSegmentData = stairGroup.endSegmentDataRef;
     const startLine = startSegmentData?.konvaLine; const endLine = endSegmentData?.konvaLine;
     const unitX = Math.cos(snappedAngleRad); const unitY = Math.sin(snappedAngleRad);
     const startLineNewEndX = projPoint.x - unitX * (stairPixelWidth / 2); const startLineNewEndY = projPoint.y - unitY * (stairPixelWidth / 2);
     const endLineNewStartX = projPoint.x + unitX * (stairPixelWidth / 2); const endLineNewStartY = projPoint.y + unitY * (stairPixelWidth / 2);

     if (startLine && startSegmentData) { /* ... update start segment points/data ... */
         startLine.points([startSegmentData.start.x, startSegmentData.start.y, startLineNewEndX, startLineNewEndY]);
         startSegmentData.end = { x: startLineNewEndX, y: startLineNewEndY };
         startSegmentData.length = Math.hypot(startLineNewEndX - startSegmentData.start.x, startLineNewEndY - startSegmentData.start.y);
         if(startSegmentData.konvaLabel) { startSegmentData.konvaLabel.startPointRef = startSegmentData.start; startSegmentData.konvaLabel.endPointRef = startSegmentData.end; }
     }
     if (endLine && endSegmentData) { /* ... update end segment points/data ... */
          endLine.points([endLineNewStartX, endLineNewStartY, endSegmentData.end.x, endSegmentData.end.y]);
          endSegmentData.start = { x: endLineNewStartX, y: endLineNewStartY };
          endSegmentData.length = Math.hypot(endSegmentData.end.x - endLineNewStartX, endSegmentData.end.y - endLineNewStartY);
          if(endSegmentData.konvaLabel) { endSegmentData.konvaLabel.startPointRef = endSegmentData.start; endSegmentData.konvaLabel.endPointRef = endSegmentData.end; }
     }

     updateDimLabelVisuals();

     const deleteButton = stairGroup.findOne('.deleteButton');
     if (deleteButton) { /* ... update delete button position/rotation ... */
        const stairVisuals = stairGroup.findOne('.stairVisuals'); // Find the visuals group
        if (stairVisuals) {
            const visualsBounds = stairVisuals.getClientRect({ relativeTo: stairGroup }); // Use visuals group bounds
            const deleteButtonSize = 16; const deleteButtonOffset = 8;
            deleteButton.position({ x: visualsBounds.x + visualsBounds.width + deleteButtonOffset, y: visualsBounds.y - deleteButtonOffset });
            deleteButton.rotation(-stairGroup.rotation()); // Counter-rotate
        }
     }

     // REMOVED -> Rotation update for indicatorText during drag

     if(state.layer) state.layer.batchDraw();
 }


function handleDeleteStair(stairGroupToDelete) {
    console.log("Attempting to delete stair:", stairGroupToDelete);
    if (!stairGroupToDelete || !state.layer) return;
    const startSegmentData = stairGroupToDelete.startSegmentDataRef; const endSegmentData = stairGroupToDelete.endSegmentDataRef;
    const originalStartPoint = stairGroupToDelete.originalSegmentStart; const originalEndPoint = stairGroupToDelete.originalSegmentEnd;
    if (!originalStartPoint || !originalEndPoint) { console.error("Missing original points."); stairGroupToDelete.destroy(); return; }
    const startLine = startSegmentData?.konvaLine; const startLabel = startSegmentData?.konvaLabel;
    const endLine = endSegmentData?.konvaLine; const endLabel = endSegmentData?.konvaLabel;
    let startIndex = -1, endIndex = -1, insertionIndex = -1;
    if (startSegmentData) startIndex = state.segments.indexOf(startSegmentData);
    if (endSegmentData) endIndex = state.segments.indexOf(endSegmentData);
    if(startIndex !== -1) insertionIndex = startIndex; else if (endIndex !== -1) insertionIndex = endIndex; else insertionIndex = state.segments.length;
    stairGroupToDelete.destroy();
    [startSegmentData, endSegmentData].filter(Boolean).forEach(segData => { const i = state.segments.indexOf(segData); if (i > -1) state.segments.splice(i, 1); });
    [startLine, startLabel, endLine, endLabel].filter(Boolean).forEach(obj => { /* ... remove from state arrays and destroy ... */
        // Added check for Konva.Arrow when removing drawnLines, just in case, though it shouldn't be there
        if (obj instanceof Konva.Line || obj instanceof Konva.Arrow) { const i = state.drawnLines.indexOf(obj); if (i > -1) state.drawnLines.splice(i, 1); }
        // Updated check to include Konva.Text when removing dimensionLabels
        else if (obj instanceof Konva.Label || obj instanceof Konva.Text) { const i = state.dimensionLabels.indexOf(obj); if (i > -1) state.dimensionLabels.splice(i, 1); }
        obj.destroy();
     });
    const mergedLength = Math.hypot(originalEndPoint.x - originalStartPoint.x, originalEndPoint.y - originalStartPoint.y);
    if (mergedLength > 1) { /* ... create merged line/label/data ... */
         const mergedLine = new Konva.Line({ points: [originalStartPoint.x, originalStartPoint.y, originalEndPoint.x, originalEndPoint.y], stroke: 'black', strokeWidth: 3, name: 'segment', strokeScaleEnabled: false });
         const mergedLabel = createDimensionLabel(originalStartPoint, originalEndPoint, mergedLength);
         const mergedSegmentData = { start: { ...originalStartPoint }, end: { ...originalEndPoint }, length: mergedLength, isStair: false, konvaLine: mergedLine, konvaLabel: mergedLabel };
         state.segments.splice(insertionIndex, 0, mergedSegmentData); state.addDrawnLine(mergedLine); state.addDimensionLabel(mergedLabel);
         if (state.railingGroup) state.railingGroup.add(mergedLine); else state.layer.add(mergedLine);
         state.layer.add(mergedLabel); mergedLabel.moveToTop();
    } else { console.warn("Merged segment too short."); /* TODO: Connect adjacent segments */ }
    state.setSelectedStairGroup(null); updateDimLabelVisuals(); generateBOM();
    if(state.layer) state.layer.draw(); // Use draw after major change
    console.log("Stair deleted.");
}


// --- End of functions ---