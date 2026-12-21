
"use strict";

// ================================================
// UART VERIFICATION STUDIO
// Frontend controller
// ================================================

const $ = (id) => document.getElementById(id);

let currentWaveform = null;


// ================================================
// API HELPER
// ================================================

async function apiRequest(url, options = {}) {

    const response = await fetch(url, options);
    const raw = await response.text();

    let data;

    try {
        data = JSON.parse(raw);
    } catch {
        throw new Error(
            `Invalid server response from ${url}: ${
                raw.slice(0, 250) || "Empty response"
            }`
        );
    }

    if (!response.ok) {
        throw new Error(
            data.error || `Server error: HTTP ${response.status}`
        );
    }

    return data;
}


// ================================================
// DISPLAY HELPERS
// ================================================

function setBadge(id, text, type = "neutral") {

    const element = $(id);

    if (!element) return;

    element.textContent = text;
    element.className = `badge ${type}`;
}


function setText(id, value) {

    const element = $(id);

    if (element) {
        element.textContent = value ?? "";
    }
}


function formatClock(value) {

    const hz = Number(value);

    if (hz >= 1_000_000) {
        return `${hz / 1_000_000} MHz`;
    }

    if (hz >= 1_000) {
        return `${hz / 1_000} kHz`;
    }

    return `${hz} Hz`;
}


function escapeHTML(value) {

    return String(value ?? "").replace(
        /[&<>"']/g,
        (character) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]
    );
}


function updateConfigDisplay() {

    const byte = $("dataByte")?.value.trim() || "0xA5";
    const baud = Number($("baudRate")?.value || 9600);
    const clock = Number($("clockFreq")?.value || 50000000);

    setText("displayData", byte.toUpperCase());
    setText("displayBaud", `${baud} bps`);
    setText("displayClock", formatClock(clock));
}


// ================================================
// SINGLE SIMULATION
// ================================================

async function runSimulation() {

    const button = $("runButton");

    if (!button) return;

    const config = {
        data_byte: $("dataByte").value.trim(),
        baud_rate: Number($("baudRate").value),
        clock_freq: Number($("clockFreq").value)
    };

    button.disabled = true;
    button.textContent = "Running simulation...";

    setBadge("simulationStatus", "RUNNING", "neutral");
    setText("simulationMessage", "Executing Cocotb verification...");

    setText("consoleOutput", "Starting simulation...\n");

    try {

        const data = await apiRequest("/api/run", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(config)
        });

        showSimulationResults(data);

        await loadWaveform();
        await loadStatus();

        setBadge(
            "simulationStatus",
            data.success ? "PASS" : "FAIL",
            data.success ? "pass" : "fail"
        );

        setText(
            "simulationMessage",
            `Simulation completed in ${data.duration_seconds} seconds.`
        );

    } catch (error) {

        setBadge("simulationStatus", "ERROR", "fail");

        setText("simulationMessage", error.message);
        setText("consoleOutput", error.message);

    } finally {

        button.disabled = false;
        button.textContent = "▶ Execute Simulation";

    }
}


// ================================================
// SIMULATION RESULTS
// ================================================

function showSimulationResults(data) {

    const results = data.results || {};

    setText("totalTests", results.total || 0);
    setText("passedTests", results.passed || 0);
    setText("failedTests", results.failed || 0);
    setText("skippedTests", results.skipped || 0);

    const table = $("testResults");

    table.innerHTML = "";

    if (!results.tests || results.tests.length === 0) {

        table.innerHTML = `
            <tr>
                <td colspan="3" class="empty">
                    No test results found.
                </td>
            </tr>
        `;

    } else {

        results.tests.forEach(test => {

            const row = document.createElement("tr");

            const name = document.createElement("td");
            name.textContent = test.name;

            const status = document.createElement("td");
            status.textContent = test.status;

            status.className =
                test.status === "PASS"
                    ? "green"
                    : test.status === "FAIL"
                        ? "red"
                        : "";

            const detail = document.createElement("td");
            detail.textContent = test.message || "—";

            row.append(name, status, detail);

            table.appendChild(row);

        });

    }

    const consoleOutput = [
        data.output || "",
        data.errors || ""
    ].filter(Boolean).join("\n");

    setText(
        "consoleOutput",
        consoleOutput || "Simulation completed."
    );
}


// ================================================
// AUTOMATED REGRESSION
// ================================================

async function runRegression() {

    const button = $("regressionButton");

    button.disabled = true;
    button.textContent = "Running regression...";

    setBadge("regressionStatus", "RUNNING", "neutral");

    setText(
        "regressionMessage",
        "Running five configurations sequentially..."
    );

    const table = $("regressionResults");

    table.innerHTML = `
        <tr>
            <td colspan="4" class="empty">
                Regression in progress. Please wait...
            </td>
        </tr>
    `;

    try {

        const data = await apiRequest("/api/regression", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: "{}"
        });

        renderRegressionResults(data);

        setBadge(
            "regressionStatus",
            data.failed === 0 ? "ALL PASSED" : "FAILURES FOUND",
            data.failed === 0 ? "pass" : "fail"
        );

        setText(
            "regressionMessage",
            `Completed in ${data.duration_seconds} seconds.`
        );

        await loadStatus();

        // The final regression case generates the latest VCD.
        await loadWaveform();

    } catch (error) {

        setBadge("regressionStatus", "ERROR", "fail");

        setText("regressionMessage", error.message);

        table.innerHTML = `
            <tr>
                <td colspan="4" class="red">
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;

    } finally {

        button.disabled = false;
        button.textContent = "▶ Run 5-Case Regression";

    }
}


// ================================================
// REGRESSION TABLE
// ================================================

function renderRegressionResults(data) {

    setText("regressionTotal", data.runs);
    setText("regressionPassed", data.passed);
    setText("regressionFailed", data.failed);
    setText("regressionRate", `${data.pass_rate}%`);

    const table = $("regressionResults");

    table.innerHTML = "";

    data.results.forEach(item => {

        const row = document.createElement("tr");

        const config = document.createElement("td");
        config.textContent = item.label;

        const tests = document.createElement("td");
        tests.textContent = `${item.passed}/${item.total}`;

        const duration = document.createElement("td");
        duration.textContent =
            `${item.duration_seconds ?? "—"} s`;

        const result = document.createElement("td");
        result.textContent = item.status;

        result.className =
            item.status === "PASS"
                ? "green"
                : "red";

        row.append(config, tests, duration, result);

        table.appendChild(row);

    });

}


// ================================================
// LOAD WAVEFORM
// ================================================

async function loadWaveform() {

    try {

        const data = await apiRequest("/api/waveform");

        currentWaveform = data;

        if (!data.available) {

            setBadge("waveStatus", "NO WAVEFORM", "neutral");

            setText(
                "waveMessage",
                "No VCD waveform available. Run a simulation first."
            );

            return;

        }

        drawWaveform(data);

        renderDecoder(data.decoder || {});
        renderCoverage(data.coverage || {});

        setBadge("waveStatus", "LOADED", "pass");

        setText(
            "waveMessage",
            `${data.signals.length} signals loaded from VCD.`
        );

    } catch (error) {

        setBadge("waveStatus", "ERROR", "fail");
        setText("waveMessage", error.message);

    }

}


// ================================================
// WAVEFORM RENDERING
// ================================================

function drawWaveform(data) {

    const canvas = $("waveCanvas");

    if (!canvas) return;

    const context = canvas.getContext("2d");

    const width = Math.max(
        canvas.clientWidth,
        600
    );

    const rowHeight = 48;
    const topMargin = 35;
    const leftMargin = 115;

    const signals = data.signals || [];

    const height =
        topMargin + signals.length * rowHeight + 20;

    const pixelRatio = window.devicePixelRatio || 1;

    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;

    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;

    context.setTransform(
        pixelRatio,
        0,
        0,
        pixelRatio,
        0,
        0
    );

    context.fillStyle = "#0b1020";
    context.fillRect(0, 0, width, height);

    const maxTime = Math.max(
        ...signals.flatMap(signal =>
            signal.points.map(point => point[0])
        ),
        1
    );

    const plotWidth = width - leftMargin - 20;

    // Horizontal time grid.

    context.strokeStyle = "#29374d";
    context.fillStyle = "#8d9bb0";
    context.font = "10px monospace";

    for (let i = 0; i <= 5; i++) {

        const x =
            leftMargin + (plotWidth * i / 5);

        context.beginPath();
        context.moveTo(x, topMargin - 10);
        context.lineTo(x, height - 10);
        context.stroke();

        context.fillText(
            `${(maxTime * i / 5).toFixed(2)} ns`,
            x - 18,
            17
        );

    }

    const colors = [
        "#60a5fa",
        "#36d399",
        "#fbbf24",
        "#c084fc",
        "#fb7185",
        "#22d3ee",
        "#a3e635"
    ];

    signals.forEach((signal, index) => {

        const y =
            topMargin + index * rowHeight;

        const color =
            colors[index % colors.length];

        context.fillStyle = "#edf3fc";
        context.font = "12px monospace";

        context.fillText(
            signal.name,
            12,
            y + 5
        );

        context.strokeStyle = color;
        context.lineWidth = 1.8;

        const points = signal.points || [];

        if (!points.length) return;

        context.beginPath();

        let previousY = null;

        points.forEach((point, pointIndex) => {

            const time = Number(point[0]);

            const value = String(point[1]).toLowerCase();

            const x =
                leftMargin + (time / maxTime) * plotWidth;

            let signalY;

            if (value === "1") {
                signalY = y - 9;
            } else if (value === "0") {
                signalY = y + 9;
            } else {
                signalY = y;
            }

            if (pointIndex === 0) {

                context.moveTo(x, signalY);

            } else {

                context.lineTo(x, previousY);
                context.lineTo(x, signalY);

            }

            previousY = signalY;

        });

        context.stroke();

    });

}


// ================================================
// PROTOCOL DECODER
// ================================================

function renderDecoder(decoder) {

    const frames = decoder.frames || [];

    setText("decodedFrames", frames.length);
    setText("validFrames", decoder.valid_frames || 0);
    setText("invalidFrames", decoder.invalid_frames || 0);

    setBadge(
        "decoderStatus",
        frames.length ? "DECODED" : "NO FRAMES",
        frames.length ? "pass" : "neutral"
    );

    const table = $("decoderResults");

    table.innerHTML = "";

    if (!frames.length) {

        table.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No UART frames decoded.
                </td>
            </tr>
        `;

        return;

    }

    frames.forEach(frame => {

        const row = document.createElement("tr");

        const values = [
            frame.index,
            frame.hex || "Invalid",
            frame.decimal ?? "—",
            frame.binary || "—",
            frame.ascii || "—",
            frame.start_bit ?? "—",
            frame.stop_bit ?? "—",
            frame.valid ? "VALID" : "INVALID"
        ];

        values.forEach((value, index) => {

            const cell = document.createElement("td");

            cell.textContent = value;

            if (index === 7) {
                cell.className =
                    frame.valid ? "green" : "red";
            }

            row.appendChild(cell);

        });

        table.appendChild(row);

    });

}


// ================================================
// FUNCTIONAL COVERAGE
// ================================================

function renderCoverage(coverage) {

    setText("uniqueBytes", coverage.unique_bytes || 0);
    setText("zeroBits", coverage.zero_bits || 0);
    setText("oneBits", coverage.one_bits || 0);

    setText(
        "patternCoverage",
        `${coverage.pattern_coverage_percent || 0}%`
    );

    const bins = coverage.pattern_bins || {};

    const mapping = {
        all_zero: "binAllZero",
        all_one: "binAllOne",
        alternating_01: "binAlternating01",
        alternating_10: "binAlternating10",
        mixed_pattern: "binMixed"
    };

    Object.entries(mapping).forEach(([key, id]) => {

        const covered = Boolean(bins[key]);

        setText(
            id,
            covered ? "COVERED" : "NOT COVERED"
        );

        $(id).className =
            covered ? "green" : "red";

    });

    setBadge(
        "coverageStatus",
        "CALCULATED",
        "pass"
    );

}


// ================================================
// HISTORY
// ================================================

async function loadStatus() {

    try {

        const data = await apiRequest("/api/status");

        const results = data.simulation || {};

        setText("totalTests", results.total || 0);
        setText("passedTests", results.passed || 0);
        setText("failedTests", results.failed || 0);
        setText("skippedTests", results.skipped || 0);

        renderHistory(data.history || []);

        setText("serverStatus", "Dashboard Connected");

    } catch (error) {

        setText("serverStatus", "Server Error");

        console.error(error);

    }

}


function renderHistory(history) {

    const table = $("historyResults");

    table.innerHTML = "";

    if (!history.length) {

        table.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    No history available.
                </td>
            </tr>
        `;

        return;

    }

    history.forEach(item => {

        const row = document.createElement("tr");

        const date = document.createElement("td");
        date.textContent = item.time || "—";

        const kind = document.createElement("td");
        kind.textContent = item.kind || "SINGLE";

        const byte = document.createElement("td");
        byte.textContent = item.data_byte || "—";

        const baud = document.createElement("td");
        baud.textContent = item.baud_rate || "—";

        const result = document.createElement("td");
        result.textContent = item.status || "—";

        result.className =
            item.status === "PASS"
                ? "green"
                : "red";

        row.append(date, kind, byte, baud, result);

        table.appendChild(row);

    });

}


// ================================================
// INPUT EVENTS
// ================================================

document.addEventListener("DOMContentLoaded", () => {

    [
        "dataByte",
        "baudRate",
        "clockFreq"
    ].forEach(id => {

        $(id)?.addEventListener(
            "input",
            updateConfigDisplay
        );

    });

    updateConfigDisplay();

    loadStatus();

    loadWaveform();

});


// ================================================
// RESPONSIVE WAVEFORM
// ================================================

window.addEventListener("resize", () => {

    if (currentWaveform?.available) {
        drawWaveform(currentWaveform);
    }

});

"use strict";

// ============================================================
// UART VERIFICATION STUDIO
// Simulation, waveform, protocol decoder, coverage, regression
// ============================================================

// DOM references
const runButton = document.getElementById("runButton");
const runConfigButton = document.getElementById("runConfigButton");
const dataInput = document.getElementById("dataByte");
const baudInput = document.getElementById("baudRate");
const clockInput = document.getElementById("clockFreq");

let latestWaveform = null;
let simulationRunning = false;
let regressionRunning = false;


// ============================================================
// API RESPONSE HANDLING
// ============================================================

async function readJsonResponse(response) {
    const text = await response.text();

    let data;

    try {
        data = JSON.parse(text);
    } catch {
        throw new Error(
            `Invalid server response (HTTP ${response.status}). ` +
            (text ? text.slice(0, 400) : "The server returned an empty response.")
        );
    }

    if (!response.ok) {
        throw new Error(
            data.error ||
            data.message ||
            `Request failed with HTTP ${response.status}.`
        );
    }

    return data;
}


// ============================================================
// CONFIGURATION DISPLAY
// ============================================================

function updateConfigDisplay() {
    const byte = dataInput.value.trim().toUpperCase();
    const baud = Number(baudInput.value);
    const clock = Number(clockInput.value);

    document.getElementById("displayData").textContent =
        byte || "—";

    document.getElementById("displayBaud").textContent =
        baud > 0 ? baud.toLocaleString() : "—";

    document.getElementById("displayClock").textContent =
        clock > 0
            ? (clock / 1000000).toFixed(2) + " MHz"
            : "—";
}

[dataInput, baudInput, clockInput].forEach(input => {
    input.addEventListener("input", updateConfigDisplay);
});


// ============================================================
// COMMON UI HELPERS
// ============================================================

function setBadge(elementId, text, state = "neutral") {
    const element = document.getElementById(elementId);

    if (!element) return;

    element.textContent = text;
    element.className = `badge ${state}`;
}

function setButtonState(button, disabled, text) {
    if (!button) return;

    button.disabled = disabled;
    button.textContent = text;
}


// ============================================================
// VERIFICATION RESULTS
// ============================================================

function showResults(data) {
    const results = data.results || {
        total: 0,
        passed: 0,
        failed: 0,
        tests: []
    };

    document.getElementById("totalTests").textContent =
        results.total;

    document.getElementById("passedTests").textContent =
        results.passed;

    document.getElementById("failedTests").textContent =
        results.failed;

    const rate = results.total
        ? Math.round(results.passed / results.total * 100)
        : 0;

    document.getElementById("passRate").textContent =
        results.total ? rate + "%" : "—";

    const table = document.getElementById("resultsTable");
    table.innerHTML = "";

    if (!results.tests || results.tests.length === 0) {
        table.innerHTML = `
            <tr>
                <td colspan="3" class="empty">
                    No test cases found in results.xml.
                </td>
            </tr>`;
    } else {
        results.tests.forEach(test => {
            const row = document.createElement("tr");

            const name = document.createElement("td");
            name.textContent = test.name;

            const suite = document.createElement("td");
            suite.textContent = test.suite || "UART";

            const result = document.createElement("td");
            result.textContent = test.status;

            result.className =
                test.status === "PASS"
                    ? "result-pass"
                    : test.status === "FAIL"
                        ? "result-fail"
                        : "";

            row.append(name, suite, result);
            table.appendChild(row);
        });
    }

    setBadge(
        "runStatus",
        data.success ? "PASS" : "FAIL",
        data.success ? "pass" : "fail"
    );
}


// ============================================================
// SIMULATION HISTORY
// ============================================================

function showHistory(history) {
    const container = document.getElementById("historyList");
    container.innerHTML = "";

    if (!history || history.length === 0) {
        container.textContent =
            "No simulation history available.";
        return;
    }

    history.forEach(item => {
        const row = document.createElement("div");
        row.className = "history-item";

        const details = document.createElement("span");

        const date = item.time
            ? new Date(item.time).toLocaleString()
            : "Unknown date";

        details.textContent =
            `${date} · ${item.data_byte || "N/A"} · ` +
            `${Number(item.baud_rate || 0).toLocaleString()} bps`;

        const summary = document.createElement("span");

        summary.textContent =
            `${item.passed ?? 0}/${item.total ?? 0} passed · ` +
            `${item.status || "UNKNOWN"}`;

        summary.style.color =
            item.status === "PASS" ? "#36d399" : "#fb7185";

        row.append(details, summary);
        container.appendChild(row);
    });
}


// ============================================================
// LOAD DASHBOARD STATUS
// ============================================================

async function loadStatus() {
    try {
        const response = await fetch("/api/status");
        const data = await readJsonResponse(response);

        showHistory(data.history || []);

        if (data.waveform_available) {
            await loadWaveform();
        }

    } catch (error) {
        console.error("Dashboard status error:", error);
    }
}


// ============================================================
// SINGLE SIMULATION
// ============================================================

async function runSimulation() {
    if (simulationRunning || regressionRunning) {
        return;
    }

    const dataByte = dataInput.value.trim();
    const baudRate = Number(baudInput.value);
    const clockFreq = Number(clockInput.value);

    const payload = {
        data_byte: dataByte,
        baud_rate: baudRate,
        clock_freq: clockFreq
    };

    simulationRunning = true;

    setButtonState(runButton, true, "Running...");
    setButtonState(
        runConfigButton,
        true,
        "Simulation Running..."
    );

    document.getElementById("configMessage").textContent =
        "Compiling and running Verilog simulation...";

    setBadge("runStatus", "RUNNING");

    document.getElementById("consoleOutput").textContent =
        "Starting Icarus Verilog and Cocotb simulation...\n";

    try {
        const response = await fetch("/api/run", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const data = await readJsonResponse(response);

        showResults(data);
        showHistory(data.history || []);

        const output = [
            data.output || "",
            data.errors || ""
        ].filter(Boolean).join("\n");

        document.getElementById("consoleOutput").textContent =
            output || "Simulation finished without console output.";

        if (data.config) {
            document.getElementById("displayData").textContent =
                "0x" + Number(data.config.data_byte)
                    .toString(16).toUpperCase().padStart(2, "0");

            document.getElementById("displayBaud").textContent =
                Number(data.config.baud_rate).toLocaleString();

            document.getElementById("displayClock").textContent =
                (data.config.clock_freq / 1000000).toFixed(2) + " MHz";
        }

        document.getElementById("configMessage").textContent =
            data.success
                ? "Simulation completed successfully."
                : "Simulation completed with failures.";

        if (data.waveform_available) {
            await loadWaveform();
        }

    } catch (error) {
        setBadge("runStatus", "ERROR", "fail");

        document.getElementById("consoleOutput").textContent =
            error.message;

        document.getElementById("configMessage").textContent =
            error.message;

    } finally {
        simulationRunning = false;

        setButtonState(runButton, false, "▶ Run Simulation");
        setButtonState(
            runConfigButton,
            false,
            "▶ Execute Simulation"
        );
    }
}


// ============================================================
// UART PROTOCOL DECODER DISPLAY
// ============================================================

function renderDecoder(decoder) {
    const status = document.getElementById("decoderStatus");
    const table = document.getElementById("decoderTable");
    const message = document.getElementById("decoderMessage");

    document.getElementById("decoderFrameCount").textContent =
        decoder ? decoder.frame_count : "0";

    document.getElementById("decoderValidCount").textContent =
        decoder ? decoder.valid_frames : "0";

    document.getElementById("decoderInvalidCount").textContent =
        decoder ? decoder.invalid_frames : "0";

    table.innerHTML = "";

    if (!decoder || !decoder.frames || decoder.frames.length === 0) {
        setBadge("decoderStatus", "NO FRAMES");

        table.innerHTML = `
            <tr>
                <td colspan="9" class="empty">
                    No UART frames could be decoded. Run a simulation first.
                </td>
            </tr>`;

        message.textContent =
            "The decoder needs a TX waveform and the configuration used for that simulation.";

        return;
    }

    decoder.frames.forEach(frame => {
        const row = document.createElement("tr");

        const values = [
            frame.index,
            Number(frame.start_time_ns).toLocaleString(undefined, {
                maximumFractionDigits: 3
            }),
            frame.binary || "UNKNOWN",
            frame.hex || "UNKNOWN",
            frame.decimal === null ? "—" : frame.decimal,
            frame.ascii || "·",
            frame.start_valid ? "0 ✓" : "INVALID",
            frame.stop_valid ? "1 ✓" : "INVALID",
            frame.valid ? "VALID" : "INVALID"
        ];

        values.forEach((value, index) => {
            const cell = document.createElement("td");
            cell.textContent = value;

            if (index === 2) {
                cell.className = "decoder-bits";
            }

            if (index === 8) {
                cell.className = frame.valid
                    ? "decoder-pass"
                    : "decoder-fail";
            }

            if (
                (index === 6 && !frame.start_valid) ||
                (index === 7 && !frame.stop_valid)
            ) {
                cell.className = "decoder-fail";
            }

            row.appendChild(cell);
        });

        table.appendChild(row);
    });

    const allValid = decoder.invalid_frames === 0;

    setBadge(
        "decoderStatus",
        allValid ? "ALL FRAMES VALID" : "FRAME ERROR",
        allValid ? "pass" : "fail"
    );

    message.textContent =
        `${decoder.valid_frames} valid and ${decoder.invalid_frames} invalid frame(s). ` +
        "UART format: 1 start bit, 8 data bits (LSB first), 1 stop bit.";
}


// ============================================================
// FUNCTIONAL COVERAGE DISPLAY
// ============================================================

function renderCoverage(coverage) {
    const status = document.getElementById("coverageStatus");

    if (!coverage) {
        setBadge("coverageStatus", "NO DATA");
        return;
    }

    document.getElementById("uniqueBytes").textContent =
        coverage.unique_bytes;

    document.getElementById("zeroBits").textContent =
        coverage.zero_bits;

    document.getElementById("oneBits").textContent =
        coverage.one_bits;

    document.getElementById("zeroPercent").textContent =
        coverage.zero_percent + "% of observed bits";

    document.getElementById("onePercent").textContent =
        coverage.one_percent + "% of observed bits";

    document.getElementById("patternCoverage").textContent =
        coverage.pattern_coverage_percent + "%";

    document.getElementById("patternBins").textContent =
        `${coverage.pattern_bins_covered}/${coverage.pattern_bins_total} pattern bins`;

    const labels = {
        all_zero: "All zero (0x00)",
        all_one: "All one (0xFF)",
        alternating_01: "Alternating 01 (0x55)",
        alternating_10: "Alternating 10 (0xAA)",
        mixed_pattern: "Mixed data pattern"
    };

    const container = document.getElementById("coverageBins");
    container.innerHTML = "";

    Object.entries(coverage.pattern_bins || {}).forEach(
        ([key, covered]) => {
            const item = document.createElement("div");

            item.className =
                "coverage-bin " + (covered ? "covered" : "uncovered");

            const marker = document.createElement("span");
            marker.textContent = covered ? "✓" : "○";

            const label = document.createElement("span");
            label.textContent = labels[key] || key;

            const state = document.createElement("strong");
            state.textContent = covered ? "COVERED" : "NOT HIT";

            item.append(marker, label, state);
            container.appendChild(item);
        }
    );

    setBadge(
        "coverageStatus",
        coverage.valid_frames ? "CALCULATED" : "NO VALID FRAMES",
        coverage.valid_frames ? "pass" : "neutral"
    );
}


// ============================================================
// WAVEFORM DRAWING
// ============================================================

function drawWaveform(data) {
    const canvas = document.getElementById("waveCanvas");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const width = Math.max(canvas.clientWidth, 300);
    const signals = data.signals || [];

    const laneHeight = 58;
    const top = 35;
    const left = 110;
    const right = 20;

    const height = Math.max(
        150,
        top + signals.length * laneHeight + 30
    );

    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.height = height + "px";

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#080d18";
    ctx.fillRect(0, 0, width, height);

    if (!signals.length) return;

    let maxTime = 0;

    signals.forEach(signal => {
        (signal.points || []).forEach(point => {
            maxTime = Math.max(maxTime, Number(point[0]));
        });
    });

    if (maxTime <= 0) maxTime = 1;

    const plotWidth = Math.max(100, width - left - right);

    function xPosition(time) {
        return left + (Number(time) / maxTime) * plotWidth;
    }

    // Time grid
    ctx.font = "11px monospace";
    ctx.fillStyle = "#8d9bb0";
    ctx.strokeStyle = "#29374d";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 5; i++) {
        const x = left + plotWidth * i / 5;

        ctx.beginPath();
        ctx.moveTo(x, 20);
        ctx.lineTo(x, height - 15);
        ctx.stroke();

        ctx.fillText(
            (maxTime * i / 5).toFixed(1),
            x - 15,
            13
        );
    }

    // Signal lanes
    signals.forEach((signal, index) => {
        const laneTop = top + index * laneHeight;
        const highY = laneTop + 8;
        const lowY = laneTop + 34;

        ctx.strokeStyle = "#29374d";
        ctx.beginPath();
        ctx.moveTo(0, laneTop + laneHeight - 1);
        ctx.lineTo(width, laneTop + laneHeight - 1);
        ctx.stroke();

        ctx.fillStyle = "#edf3fc";
        ctx.font = "12px monospace";
        ctx.fillText(signal.name, 12, laneTop + 26);

        const points = signal.points || [];

        if (!points.length) return;

        ctx.strokeStyle = "#36d399";
        ctx.lineWidth = 2;
        ctx.beginPath();

        let previousY = null;

        points.forEach((point, pointIndex) => {
            const x = xPosition(point[0]);
            const value = String(point[1]).toLowerCase();

            let y;

            if (value === "1") {
                y = highY;
            } else if (value === "0") {
                y = lowY;
            } else {
                y = laneTop + 21;
            }

            if (pointIndex === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, previousY);
                ctx.lineTo(x, y);
            }

            previousY = y;
        });

        ctx.stroke();

        if (signal.name === "tx_data") {
            ctx.fillStyle = "#60a5fa";
            ctx.font = "10px monospace";

            points.forEach((point, pointIndex) => {
                if (pointIndex === 0 || pointIndex % 2 === 0) {
                    ctx.fillText(
                        String(point[1]),
                        xPosition(point[0]) + 3,
                        laneTop + 53
                    );
                }
            });
        }
    });
}


// ============================================================
// LOAD VCD WAVEFORM
// ============================================================

async function loadWaveform() {
    const badge = document.getElementById("waveStatus");
    const message = document.getElementById("waveMessage");

    setBadge("waveStatus", "LOADING");

    try {
        const response = await fetch("/api/waveform");
        const data = await readJsonResponse(response);

        if (!data.available || !data.signals || !data.signals.length) {
            throw new Error(
                "No waveform data found. Run a simulation first."
            );
        }

        latestWaveform = data;

        drawWaveform(data);
        renderDecoder(data.decoder);
        renderCoverage(data.coverage);

        setBadge("waveStatus", "VCD LOADED", "pass");

        message.textContent =
            `${data.signals.length} signals loaded from uart_tx.vcd`;

    } catch (error) {
        setBadge("waveStatus", "UNAVAILABLE");

        message.textContent = error.message;

        renderDecoder(null);
        renderCoverage(null);
    }
}


// ============================================================
// REGRESSION TESTING
// ============================================================

function renderRegressionResults(data) {
    const campaign = data.campaign;
    const results = data.results || [];

    document.getElementById("regressionTotal").textContent =
        campaign.total_configurations;

    document.getElementById("regressionPassed").textContent =
        campaign.passed_configurations;

    document.getElementById("regressionFailed").textContent =
        campaign.failed_configurations;

    document.getElementById("regressionTests").textContent =
        campaign.total_tests;

    document.getElementById("regressionTestsPassed").textContent =
        campaign.passed_tests;

    document.getElementById("regressionTestsFailed").textContent =
        campaign.failed_tests;

    const skippedElement =
        document.getElementById("regressionTestsSkipped");

    if (skippedElement) {
        skippedElement.textContent =
            campaign.skipped_tests ?? 0;
    }

    document.getElementById("regressionDuration").textContent =
        Number(campaign.duration_seconds).toFixed(2) + " s";

    const table = document.getElementById("regressionTable");
    table.innerHTML = "";

    if (!results.length) {
        table.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No configuration results returned.
                </td>
            </tr>`;
        return;
    }

    results.forEach(result => {
        const row = document.createElement("tr");

        const values = [
            result.test_id,
            result.data_byte,
            Number(result.baud_rate).toLocaleString() + " bps",
            result.passed ?? 0,
            result.failed ?? 0,
            result.skipped ?? 0,
            Number(result.duration_seconds || 0).toFixed(2) + " s",
            result.status
        ];

        values.forEach((value, index) => {
            const cell = document.createElement("td");
            cell.textContent = value;

            if (index === 7) {
                cell.className =
                    result.status === "PASS"
                        ? "result-pass"
                        : "result-fail";
            }

            row.appendChild(cell);
        });

        table.appendChild(row);
    });
}


// ============================================================
// RUN REGRESSION CAMPAIGN
// ============================================================

async function runRegression() {
    if (simulationRunning || regressionRunning) {
        return;
    }

    const button = document.getElementById("regressionButton");
    const message = document.getElementById("regressionMessage");
    const table = document.getElementById("regressionTable");

    regressionRunning = true;

    setButtonState(
        button,
        true,
        "Running Regression Campaign..."
    );

    setBadge("regressionStatus", "RUNNING");

    message.textContent =
        "Running five configurations sequentially. Please wait...";

    table.innerHTML = `
        <tr>
            <td colspan="8" class="empty">
                Regression campaign in progress...
            </td>
        </tr>`;

    try {
        const response = await fetch("/api/regression", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({})
        });

        const data = await readJsonResponse(response);

        if (!data.campaign || !Array.isArray(data.results)) {
            throw new Error(
                "The server returned an incomplete regression response."
            );
        }

        renderRegressionResults(data);

        setBadge(
            "regressionStatus",
            data.success ? "PASS" : "FAIL",
            data.success ? "pass" : "fail"
        );

        message.textContent = data.success
            ? "All regression configurations completed successfully."
            : "Regression completed with failures. Inspect the configuration results.";

        showHistory(data.history || []);

        // The final regression run generates the latest VCD.
        if (data.results.length > 0) {
            await loadWaveform();
        }

        // Show final regression summary in the console.
        const summary = [
            "UART REGRESSION CAMPAIGN",
            "========================",
            `Configurations: ${data.campaign.total_configurations}`,
            `Passed configurations: ${data.campaign.passed_configurations}`,
            `Failed configurations: ${data.campaign.failed_configurations}`,
            `Total tests: ${data.campaign.total_tests}`,
            `Passed tests: ${data.campaign.passed_tests}`,
            `Failed tests: ${data.campaign.failed_tests}`,
            `Skipped tests: ${data.campaign.skipped_tests}`,
            `Duration: ${data.campaign.duration_seconds} seconds`
        ].join("\n");

        document.getElementById("consoleOutput").textContent =
            summary;

    } catch (error) {
        setBadge("regressionStatus", "ERROR", "fail");

        message.textContent = error.message;

        table.innerHTML = "";

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 8;
        cell.className = "empty";
        cell.textContent = error.message;

        row.appendChild(cell);
        table.appendChild(row);

        document.getElementById("consoleOutput").textContent =
            "REGRESSION ERROR\n" + error.message;

    } finally {
        regressionRunning = false;

        setButtonState(
            button,
            false,
            "▶ Run Regression Campaign"
        );
    }
}


// ============================================================
// WINDOW RESIZE
// ============================================================

window.addEventListener("resize", () => {
    if (latestWaveform) {
        drawWaveform(latestWaveform);
    }
});


// ============================================================
// INITIALIZE DASHBOARD
// ============================================================

updateConfigDisplay();
loadStatus();
