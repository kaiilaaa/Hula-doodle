
// =============================================
// HULA DOODLE - MAIN JAVASCRIPT
// Drawing Pad + TensorFlow.js Predictions
// =============================================


// =============================================
// 1. GET HTML ELEMENTS
// =============================================

const pad = document.getElementById("pad");
const ctx = pad.getContext("2d");

const tiny = document.getElementById("tiny");
const tinyCtx = tiny.getContext("2d");

const headline = document.getElementById("headline");
const bars = document.getElementById("bars");

const undoButton = document.getElementById("undo");
const clearButton = document.getElementById("clear");


// =============================================
// 2. VARIABLES
// =============================================

// Stores every drawing line
// Each line contains [x, y] points

let strokes = [];

// Current line being drawn
let currentStroke = null;

// Drawing status
let isDrawing = false;

// Neural network
let model = null;

// Category names
let labels = [];

// Prediction timing
let guessTimer = null;
let lastGuessTime = 0;

const GUESS_INTERVAL = 90;


// =============================================
// 3. DRAWING STYLE
// =============================================

ctx.strokeStyle = "#2B1416";
ctx.fillStyle = "#2B1416";

ctx.lineWidth = 14;
ctx.lineCap = "round";
ctx.lineJoin = "round";


// =============================================
// 4. LOAD THE NEURAL NETWORK
// =============================================

async function loadModel() {

    headline.textContent = "Loading Hula Doodle's brain...";

    try {

        // Wait until TensorFlow.js is ready
        await tf.ready();

        // Load the trained model
        const loadedModel = await tf.loadLayersModel(
            "model/model.json"
        );

        // Load the category names
        const response = await fetch("model/labels.json");

        if (!response.ok) {
            throw new Error("Could not load model/labels.json");
        }

        const loadedLabels = await response.json();

        // Check the labels
        if (
            !Array.isArray(loadedLabels) ||
            loadedLabels.length !== 20 ||
            !loadedLabels.every(name => typeof name === "string")
        ) {
            throw new Error("The labels file must contain 20 category names.");
        }

        // Check model input and output
        if (
            loadedModel.inputs[0].shape.slice(1).join(",") !== "28,28,1" ||
            loadedModel.outputs[0].shape.slice(1).join(",") !== "20"
        ) {
            loadedModel.dispose();

            throw new Error("The model has an unexpected input or output shape.");
        }

        // Save the loaded model and labels
        model = loadedModel;
        labels = loadedLabels;

        headline.textContent = "Draw anything!";

        console.log("Hula Doodle model loaded successfully!");
        console.log("Categories:", labels);

        // Predict if the user already drew something
        if (countPoints() >= 5) {
            requestGuess();
        }

    } catch (error) {

        console.error("Model loading error:", error);

        model = null;

        headline.textContent =
            "Could not load the model. Check your model folder and files.";

    }

}


// =============================================
// 5. GET CANVAS POSITION
// =============================================

function getCanvasPosition(event) {

    const rect = pad.getBoundingClientRect();

    // Convert screen coordinates to 800 x 800 canvas coordinates
    const x =
        (event.clientX - rect.left) *
        (pad.width / rect.width);

    const y =
        (event.clientY - rect.top) *
        (pad.height / rect.height);

    return [x, y];

}


// =============================================
// 6. COUNT DRAWING POINTS
// =============================================

function countPoints() {

    return strokes.reduce(
        (total, stroke) => total + stroke.length,
        0
    );

}


// =============================================
// 7. REDRAW THE CANVAS
// =============================================

function redraw() {

    // Clear the drawing pad
    ctx.clearRect(0, 0, pad.width, pad.height);

    ctx.strokeStyle = "#2B1416";
    ctx.fillStyle = "#2B1416";

    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Draw all saved strokes
    for (const stroke of strokes) {

        if (stroke.length === 0) {
            continue;
        }

        ctx.beginPath();

        ctx.moveTo(stroke[0][0], stroke[0][1]);

        for (let i = 1; i < stroke.length; i++) {

            ctx.lineTo(
                stroke[i][0],
                stroke[i][1]
            );

        }

        ctx.stroke();

        // Display a dot for a single-point stroke
        if (stroke.length === 1) {

            ctx.beginPath();

            ctx.arc(
                stroke[0][0],
                stroke[0][1],
                7,
                0,
                Math.PI * 2
            );

            ctx.fill();

        }

    }

}


// =============================================
// 8. CREATE THE 28 x 28 IMAGE
// =============================================

function makeTinyPicture() {

    // Collect all drawing points
    const allPoints = strokes.flat();

    // Start with a black background
    tinyCtx.setTransform(1, 0, 0, 1, 0, 0);

    tinyCtx.fillStyle = "black";
    tinyCtx.fillRect(0, 0, 28, 28);

    // Return an empty image if there are no points
    if (allPoints.length === 0) {

        return new Float32Array(28 * 28);

    }

    // Find the drawing boundaries
    const xs = allPoints.map(point => point[0]);
    const ys = allPoints.map(point => point[1]);

    const left = Math.min(...xs);
    const top = Math.min(...ys);

    const right = Math.max(...xs);
    const bottom = Math.max(...ys);

    const width = right - left;
    const height = bottom - top;

    // Calculate scale
    const largerSide = Math.max(width, height);

    // Handle a drawing consisting of only one point
    const scale = 255 / Math.max(largerSide, 1);

    // Calculate scaled drawing dimensions
    const scaledWidth = width * scale;
    const scaledHeight = height * scale;

    // Center the drawing inside a 304 x 304 box
    const offsetX = (304 - scaledWidth) / 2 - left * scale;
    const offsetY = (304 - scaledHeight) / 2 - top * scale;

    // Set the transformation from 304 x 304 to 28 x 28
    tinyCtx.setTransform(
        28 / 304,
        0,
        0,
        28 / 304,
        0,
        0
    );

    // Draw white lines
    tinyCtx.strokeStyle = "white";
    tinyCtx.fillStyle = "white";

    tinyCtx.lineWidth = 16;
    tinyCtx.lineCap = "round";
    tinyCtx.lineJoin = "round";

    // Draw every saved stroke
    for (const stroke of strokes) {

        if (stroke.length === 0) {
            continue;
        }

        const firstX = stroke[0][0] * scale + offsetX;
        const firstY = stroke[0][1] * scale + offsetY;

        tinyCtx.beginPath();
        tinyCtx.moveTo(firstX, firstY);

        for (let i = 1; i < stroke.length; i++) {

            const x = stroke[i][0] * scale + offsetX;
            const y = stroke[i][1] * scale + offsetY;

            tinyCtx.lineTo(x, y);

        }

        tinyCtx.stroke();

        // Draw a dot for a single-point stroke
        if (stroke.length === 1) {

            tinyCtx.beginPath();

            tinyCtx.arc(
                firstX,
                firstY,
                8,
                0,
                Math.PI * 2
            );

            tinyCtx.fill();

        }

    }

    // Read the 28 x 28 pixels
    const imageData = tinyCtx.getImageData(
        0,
        0,
        28,
        28
    );

    // Convert the red channel into normalized float values
    const pixels = new Float32Array(784);

    for (let i = 0; i < 784; i++) {

        pixels[i] = imageData.data[i * 4] / 255;

    }

    return pixels;

}


// =============================================
// 9. MAKE A PREDICTION
// =============================================

function guess() {

    // Do not predict before the model is loaded
    if (!model) {
        return;
    }

    // Require at least 5 drawing points
    if (countPoints() < 5) {
        return;
    }

    try {

        // Prepare the 28 x 28 image
        const picture = makeTinyPicture();

        // Predict using TensorFlow.js
        // tf.tidy automatically disposes temporary tensors
        const scores = tf.tidy(() => {

            const input = tf.tensor4d(
                picture,
                [1, 28, 28, 1]
            );

            const output = model.predict(input);

            return Array.from(output.dataSync());

        });

        // Sort categories by prediction score
        const results = scores
            .map((score, index) => ({
                name: labels[index],
                confidence: score
            }))
            .sort((a, b) => b.confidence - a.confidence);

        // Get the best prediction
        const best = results[0];

        // Display the best guess
        headline.textContent =
            `I think it's a ${best.name}!`;

        // Clear previous guesses
        bars.innerHTML = "";

        // Display the top 3 guesses
        results.slice(0, 3).forEach((result, index) => {

            const li = document.createElement("li");

            const percentage = (
                result.confidence * 100
            ).toFixed(2);

            li.textContent =
                `${result.name} — ${percentage}%`;

            bars.appendChild(li);

        });

        console.log("Prediction:", results.slice(0, 3));

    } catch (error) {

        console.error("Prediction error:", error);

        headline.textContent =
            "Something went wrong while guessing.";

    }

}


// =============================================
// 10. CONTROL PREDICTION FREQUENCY
// =============================================

function requestGuess() {

    // Do not guess with fewer than 5 points
    if (countPoints() < 5 || !model) {
        return;
    }

    // Do not create multiple timers
    if (guessTimer !== null) {
        return;
    }

    // Calculate the time until the next allowed guess
    const elapsed = Date.now() - lastGuessTime;

    const delay = Math.max(
        0,
        GUESS_INTERVAL - elapsed
    );

    guessTimer = setTimeout(() => {

        guessTimer = null;

        lastGuessTime = Date.now();

        guess();

    }, delay);

}


// =============================================
// 11. START DRAWING
// =============================================

pad.addEventListener("pointerdown", function(event) {

    event.preventDefault();

    isDrawing = true;

    pad.setPointerCapture(event.pointerId);

    // Start a new stroke
    currentStroke = [];

    // Save the starting point
    const point = getCanvasPosition(event);

    currentStroke.push(point);

    strokes.push(currentStroke);

    redraw();

});


// =============================================
// 12. CONTINUE DRAWING
// =============================================

pad.addEventListener("pointermove", function(event) {

    if (!isDrawing || currentStroke === null) {
        return;
    }

    event.preventDefault();

    // Get the new drawing point
    const point = getCanvasPosition(event);

    // Save the point
    currentStroke.push(point);

    // Update the drawing pad
    redraw();

    // Schedule a prediction
    requestGuess();

});


// =============================================
// 13. STOP DRAWING
// =============================================

function stopDrawing(event) {

    if (!isDrawing) {
        return;
    }

    isDrawing = false;
    currentStroke = null;

    // Release pointer capture
    if (pad.hasPointerCapture(event.pointerId)) {

        pad.releasePointerCapture(event.pointerId);

    }

    // Predict after the user finishes drawing
    requestGuess();

}

pad.addEventListener("pointerup", stopDrawing);
pad.addEventListener("pointercancel", stopDrawing);


// =============================================
// 14. UNDO LAST STROKE
// =============================================

undoButton.addEventListener("click", function() {

    // Remove the last line
    strokes.pop();

    // Redraw the remaining lines
    redraw();

    // Update the prediction
    if (countPoints() >= 5) {

        requestGuess();

    } else {

        headline.textContent = "Draw anything";
        bars.innerHTML = "";

    }

});


// =============================================
// 15. CLEAR ALL DRAWINGS
// =============================================

clearButton.addEventListener("click", function() {

    // Remove all strokes
    strokes = [];

    currentStroke = null;
    isDrawing = false;

    // Clear the drawing pad
    redraw();

    // Clear the small preview
    tinyCtx.setTransform(1, 0, 0, 1, 0, 0);
    tinyCtx.fillStyle = "black";
    tinyCtx.fillRect(0, 0, 28, 28);

    // Clear predictions
    headline.textContent = "Draw anything";
    bars.innerHTML = "";

    // Cancel a pending prediction
    if (guessTimer !== null) {

        clearTimeout(guessTimer);
        guessTimer = null;

    }

});


// =============================================
// 16. INITIALIZE HULA DOODLE
// =============================================

// Prepare the drawing canvas
redraw();

// Prepare the tiny preview
tinyCtx.fillStyle = "black";
tinyCtx.fillRect(0, 0, 28, 28);

// Load the trained neural network
loadModel();

console.log("Hula Doodle is starting...");
