// state.js - Shared application state

// Railing settings (initialized by initializeRailingSettings)
export let railingSettings = {};

// Drawing state
export let points = [];
export let segments = []; // Stores { start, end, length, isStair, konvaLine, konvaLabel }
export let drawnLines = []; // Stores Konva.Line objects for segments
export let dimensionLabels = []; // Stores Konva.Label objects for dimensions
export let isDrawing = true; // Start in drawing mode
export let isClosed = false;

// Stair State
export let stairModeActive = false; // Are we in stair placement mode?
export let stairParams = { // Default parameters
    rise: 7,
    run: 11,
    quantity: 10,
    width: 36,
    direction: 'up' // *** ADDED: Default direction ***
};
export let selectedStairGroup = null; // Track selected stair Konva.Group

// Konva object references
export let stage = null;
export let layer = null;
export let railingGroup = null; // Konva.Group for the main railing shape (lines only)
export let transformer = null; // Konva.Transformer for the railingGroup


// Function to initialize settings from DOM
export function initializeRailingSettings() {
    railingSettings = {
        series: document.getElementById("series") ? document.getElementById("series").value : 'american',
        infill: document.getElementById("infill") ? document.getElementById("infill").value : 'vertical-cable',
        height: document.getElementById("height") ? parseInt(document.getElementById("height").value) : 36,
        postSize: document.getElementById("postSize") ? document.getElementById("postSize").value : '2-1/2',
    };
     if (railingSettings.series === "chesapeake") {
        railingSettings.postSize = "3-1/4";
        const postSizeSelect = document.getElementById("postSize");
        if(postSizeSelect) { postSizeSelect.value = "3-1/4"; postSizeSelect.disabled = true; }
     }
    console.log("Initialized railingSettings:", railingSettings);
}

// --- Functions to Modify State ---
export function setStage(konvaStage) { stage = konvaStage; }
export function setLayer(konvaLayer) { layer = konvaLayer; }
export function setRailingGroup(group) { railingGroup = group; }
export function setTransformer(konvaTransformer) { transformer = konvaTransformer; }
export function setPoints(newPoints) { points = newPoints; }
export function setSegments(newSegments) { segments = newSegments; }
export function addPoint(point) { points.push(point); }
export function addSegment(segment) { segments.push(segment); }
export function addDrawnLine(line) { drawnLines.push(line); }
export function addDimensionLabel(label) { dimensionLabels.push(label); }

export function resetDrawingState() {
    points = [];
    segments = []; // Clear segment data
    drawnLines = []; // Clear Konva lines array
    dimensionLabels = []; // Clear Konva labels array
    isDrawing = true;
    isClosed = false;
    stairModeActive = false; // Also reset stair mode on full reset
    selectedStairGroup = null; // Reset selected stair

    // Clear Konva objects more robustly
    if(layer) {
        // Destroy individual elements/groups we track
        if (transformer) {
            transformer.destroy();
            transformer = null;
        }
         if (railingGroup) {
             railingGroup.destroy();
             railingGroup = null;
         }
         // Find and destroy all stair groups added directly to layer
         layer.find('.stairGroup').forEach(group => group.destroy());
         // Find and destroy elements by name/type if added directly
         layer.find('.segment').forEach(line => line.destroy());
         layer.find('.dimensionLabel').forEach(label => label.destroy());
         layer.find('.startMarker').forEach(marker => marker.destroy());
         // Previews should be handled/destroyed by drawing logic, but clear just in case
         layer.find('.previewLine, .alignmentGuide, .snapCircle, .previewLabel, .stairPreviewContainer').forEach(p => p.destroy());

        // We might not need layer.destroyChildren() if we manage everything above
        // layer.destroyChildren(); // Use if unsure about stray elements
        layer.draw(); // Redraw the empty layer
    }
    // Nullify refs again just to be sure
    railingGroup = null; transformer = null;
    console.log("Drawing state reset.");
}

export function setIsDrawing(state) { isDrawing = state; }
export function setIsClosed(state) { isClosed = state; }

// Stair State Modifiers
export function setStairModeActive(active) { stairModeActive = active; }

export function updateStairParam(param, value) {
    // Handle direction separately as it's not a number
    if (param === 'direction') {
        if (value === 'up' || value === 'down') {
            stairParams.direction = value;
            console.log("Updated stair params:", stairParams);
        } else {
             console.warn(`Invalid value "${value}" for stair parameter "direction". Keeping previous value: ${stairParams.direction}`);
             const inputEl = document.getElementById(`stairDirection`); // Assuming select element ID
             if (inputEl) inputEl.value = stairParams.direction;
        }
        return; // Exit after handling direction
    }

    // Existing number handling
    if (stairParams.hasOwnProperty(param)) {
        const numValue = parseFloat(value);
        if (!isNaN(numValue) && numValue >= 0) { // Basic validation: ensure number >= 0
             stairParams[param] = numValue;
             console.log("Updated stair params:", stairParams);
        } else {
            console.warn(`Invalid value "${value}" for stair parameter "${param}". Keeping previous value: ${stairParams[param]}`);
             const inputEl = document.getElementById(`stair${param.charAt(0).toUpperCase() + param.slice(1)}`); // e.g., stairRise
             if (inputEl) inputEl.value = stairParams[param];
        }
    }
}

export function setSelectedStairGroup(stairGroup) {
    // Deselect previous one if any
    if (selectedStairGroup && selectedStairGroup !== stairGroup) {
        console.log("Deselecting previous stair:", selectedStairGroup.id());
        // Remove visual indication (highlight) - find the visuals group
        const prevStairVisuals = selectedStairGroup.findOne('.stairVisuals');
        if (prevStairVisuals) {
             // Find the outline within the visuals group to change stroke
            const prevOutline = prevStairVisuals.findOne('.stairOutline');
            if(prevOutline) {
                prevOutline.stroke('black'); // Revert to default
                prevOutline.strokeWidth(2);
            }
        }
        // Hide its delete button
         const prevDeleteButton = selectedStairGroup.findOne('.deleteButton');
         if (prevDeleteButton) prevDeleteButton.visible(false);
    }

    selectedStairGroup = stairGroup; // Update selected group

    // Add visual indication to the new selection (if any)
    if (selectedStairGroup) {
        console.log("Selecting new stair:", selectedStairGroup.id());
        // Add visual indication (highlight) - find the visuals group
        const currentStairVisuals = selectedStairGroup.findOne('.stairVisuals');
         if (currentStairVisuals) {
             // Find the outline within the visuals group to change stroke
            const currentOutline = currentStairVisuals.findOne('.stairOutline');
             if(currentOutline) {
                currentOutline.stroke('dodgerblue'); // Highlight color
                currentOutline.strokeWidth(3); // Make highlight thicker
             }
         }
         // Show its delete button
         const currentDeleteButton = selectedStairGroup.findOne('.deleteButton');
         if (currentDeleteButton) currentDeleteButton.visible(true).moveToTop(); // Ensure button is visible and on top

        // Deselect the main railing transformer if active
        if (transformer && transformer.nodes().length > 0) {
             console.log("Deselecting main transformer because stair was selected.");
             transformer.nodes([]);
        }
    } else {
         console.log("Deselecting stair, no new selection.");
    }

    if(layer) layer.batchDraw(); // Redraw to show changes/highlights
}