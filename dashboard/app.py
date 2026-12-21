
from flask import Flask, render_template, jsonify, request
from pathlib import Path
from datetime import datetime
from bisect import bisect_right
import subprocess
import xml.etree.ElementTree as ET
import threading
import json
import os
import re
import math
import time

app = Flask(__name__)

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "dashboard" / "data"
HISTORY_FILE = DATA_DIR / "history.json"
RESULTS_FILE = ROOT / "results.xml"
VCD_FILE = ROOT / "uart_tx.vcd"

DATA_DIR.mkdir(parents=True, exist_ok=True)

if not HISTORY_FILE.exists():
    HISTORY_FILE.write_text("[]")

simulation_lock = threading.Lock()


# ==================================================
# HISTORY MANAGEMENT
# ==================================================

def read_history():
    try:
        data = json.loads(HISTORY_FILE.read_text())
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def save_history(record):
    history = read_history()
    history.insert(0, record)
    HISTORY_FILE.write_text(
        json.dumps(history[:50], indent=4)
    )


# ==================================================
# RESULTS XML
# ==================================================

def empty_results():
    return {
        "tests": [],
        "passed": 0,
        "failed": 0,
        "skipped": 0,
        "total": 0
    }


def parse_results():
    if not RESULTS_FILE.exists():
        return empty_results()

    try:
        root = ET.parse(RESULTS_FILE).getroot()
    except (ET.ParseError, OSError):
        return empty_results()

    tests = []

    for case in root.iter("testcase"):
        failure = case.find("failure")
        error = case.find("error")
        skipped = case.find("skipped")

        if failure is not None or error is not None:
            result = "FAIL"
            message = (
                failure.get("message", "")
                if failure is not None
                else error.get("message", "")
            )
        elif skipped is not None:
            result = "SKIP"
            message = ""
        else:
            result = "PASS"
            message = ""

        tests.append({
            "name": case.get("name", "Unknown"),
            "suite": case.get("classname", ""),
            "status": result,
            "message": message
        })

    return {
        "tests": tests,
        "passed": sum(t["status"] == "PASS" for t in tests),
        "failed": sum(t["status"] == "FAIL" for t in tests),
        "skipped": sum(t["status"] == "SKIP" for t in tests),
        "total": len(tests)
    }


# ==================================================
# CONFIGURATION VALIDATION
# ==================================================

def validate_config(data):
    try:
        raw_byte = str(
            data.get("data_byte", "0xA5")
        ).strip().lower()

        if raw_byte.startswith("0x"):
            raw_byte = raw_byte[2:]

        test_data = int(raw_byte, 16)

        clock_freq = int(
            data.get("clock_freq", 50000000)
        )

        baud_rate = int(
            data.get("baud_rate", 9600)
        )

    except (TypeError, ValueError):
        raise ValueError(
            "Enter a valid hexadecimal byte and integer frequencies."
        )

    if not 0 <= test_data <= 255:
        raise ValueError(
            "Data byte must be between 0x00 and 0xFF."
        )

    if not 1_000_000 <= clock_freq <= 200_000_000:
        raise ValueError(
            "Clock frequency must be between 1 MHz and 200 MHz."
        )

    if not 300 <= baud_rate <= 1_000_000:
        raise ValueError(
            "Baud rate must be between 300 and 1,000,000."
        )

    if clock_freq < baud_rate * 2:
        raise ValueError(
            "Clock frequency must be at least twice the baud rate."
        )

    cycles_per_bit = clock_freq // baud_rate

    if cycles_per_bit < 2:
        raise ValueError("Invalid clock cycles per bit.")

    clock_period_ps = round(
        1_000_000_000_000 / clock_freq
    )

    if clock_period_ps <= 0:
        raise ValueError(
            "Clock period is below simulator precision."
        )

    return {
        "data_byte": test_data,
        "clock_freq": clock_freq,
        "baud_rate": baud_rate,
        "cycles_per_bit": cycles_per_bit,
        "actual_baud_rate": clock_freq / cycles_per_bit
    }


# ==================================================
# VCD WAVEFORM PARSER
# ==================================================

def parse_vcd():

    if not VCD_FILE.exists():
        return {
            "available": False,
            "signals": [],
            "timescale_ns": None
        }

    signal_names = {
        "clk",
        "rst",
        "tx_start",
        "tx_data",
        "tx",
        "tx_busy",
        "tx_done"
    }

    identifiers = {}
    signals = {}
    scope = []

    timescale_ns = 0.001
    current_time = 0
    in_header = True
    waiting_for_timescale = False

    factors_to_ns = {
        "s": 1_000_000_000,
        "ms": 1_000_000,
        "us": 1_000,
        "ns": 1,
        "ps": 0.001,
        "fs": 0.000001
    }

    def read_timescale(text):
        match = re.search(
            r"(\d+)\s*(s|ms|us|ns|ps|fs)",
            text
        )

        if match:
            return (
                int(match.group(1))
                * factors_to_ns[match.group(2)]
            )

        return None

    try:
        with VCD_FILE.open(
            "r",
            errors="replace"
        ) as file:

            for raw_line in file:

                line = raw_line.strip()

                if in_header:

                    if line.startswith("$timescale"):
                        parsed = read_timescale(line)

                        if parsed is not None:
                            timescale_ns = parsed
                        elif "$end" not in line:
                            waiting_for_timescale = True

                        continue

                    if waiting_for_timescale:
                        parsed = read_timescale(line)

                        if parsed is not None:
                            timescale_ns = parsed

                        if "$end" in line:
                            waiting_for_timescale = False

                        continue

                    if line.startswith("$scope"):
                        parts = line.split()

                        if len(parts) >= 3:
                            scope.append(parts[2])

                    elif line.startswith("$upscope"):
                        if scope:
                            scope.pop()

                    elif line.startswith("$var"):
                        parts = line.split()

                        if len(parts) >= 6:
                            identifier = parts[3]
                            name = parts[4]

                            if (
                                name in signal_names
                                and scope
                                and scope[0] == "uart_tx_tb"
                                and len(scope) == 1
                            ):
                                identifiers[identifier] = name
                                signals[name] = []

                    elif line.startswith("$enddefinitions"):
                        in_header = False

                    continue

                if not line:
                    continue

                if line.startswith("#"):
                    try:
                        current_time = int(line[1:])
                    except ValueError:
                        pass

                    continue

                value = None
                identifier = None

                if line[0] in "01xXzZ":
                    value = line[0].lower()
                    identifier = line[1:].strip()

                elif line[0] in "bB":
                    parts = line[1:].split()

                    if len(parts) == 2:
                        value = parts[0].lower()
                        identifier = parts[1]

                if identifier in identifiers:
                    name = identifiers[identifier]

                    signals[name].append([
                        current_time * timescale_ns,
                        value
                    ])

    except OSError:
        return {
            "available": False,
            "signals": [],
            "timescale_ns": None
        }

    # Reduce clock transitions for browser rendering.
    # Preserve TX transitions for protocol decoding.

    max_clock_points = 1200

    if len(signals.get("clk", [])) > max_clock_points:

        points = signals["clk"]
        step = math.ceil(
            len(points) / max_clock_points
        )

        reduced = points[::step]

        if reduced and reduced[-1] != points[-1]:
            reduced.append(points[-1])

        signals["clk"] = reduced

    return {
        "available": bool(signals),
        "timescale_ns": timescale_ns,
        "signals": [
            {
                "name": name,
                "points": points
            }
            for name, points in signals.items()
        ]
    }


# ==================================================
# UART PROTOCOL DECODER
# ==================================================

def decode_uart_frames(waveform, config):

    if not waveform.get("available") or not config:
        return []

    tx_signal = next(
        (
            item
            for item in waveform["signals"]
            if item["name"] == "tx"
        ),
        None
    )

    points = (
        tx_signal.get("points", [])
        if tx_signal
        else []
    )

    if len(points) < 2:
        return []

    try:
        clock_freq = int(config["clock_freq"])
        baud_rate = int(config["baud_rate"])

        cycles_per_bit = clock_freq // baud_rate

    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        return []

    if clock_freq <= 0 or baud_rate <= 0:
        return []

    if cycles_per_bit < 2:
        return []

    timestamps = [
        float(point[0])
        for point in points
    ]

    values = [
        str(point[1]).lower()
        for point in points
    ]

    bit_period_ns = (
        cycles_per_bit
        * 1_000_000_000
        / clock_freq
    )

    def value_at(sample_time):
        position = (
            bisect_right(timestamps, sample_time) - 1
        )

        return (
            values[position]
            if position >= 0
            else None
        )

    frames = []
    next_frame_allowed = float("-inf")

    for index in range(1, len(points)):

        timestamp = timestamps[index]

        falling_edge = (
            values[index - 1] == "1"
            and values[index] == "0"
        )

        if not falling_edge:
            continue

        if timestamp < next_frame_allowed:
            continue

        start_sample = value_at(
            timestamp + 0.5 * bit_period_ns
        )

        if start_sample != "0":
            continue

        bits = [
            value_at(
                timestamp
                + (1.5 + bit_index) * bit_period_ns
            )
            for bit_index in range(8)
        ]

        stop_sample = value_at(
            timestamp + 9.5 * bit_period_ns
        )

        data_valid = all(
            bit in ("0", "1")
            for bit in bits
        )

        decoded_value = None

        if data_valid:
            decoded_value = sum(
                (1 << bit_index)
                for bit_index, bit in enumerate(bits)
                if bit == "1"
            )

        ascii_value = None

        if decoded_value is not None:
            ascii_value = (
                chr(decoded_value)
                if 32 <= decoded_value <= 126
                else "·"
            )

        start_valid = start_sample == "0"
        stop_valid = stop_sample == "1"

        frames.append({
            "index": len(frames) + 1,
            "start_time_ns": round(timestamp, 3),
            "start_bit": start_sample,
            "data_bits_lsb_first": bits,
            "binary": (
                "".join(reversed(bits))
                if data_valid
                else None
            ),
            "hex": (
                f"0x{decoded_value:02X}"
                if decoded_value is not None
                else None
            ),
            "decimal": decoded_value,
            "ascii": ascii_value,
            "stop_bit": stop_sample,
            "start_valid": start_valid,
            "data_valid": data_valid,
            "stop_valid": stop_valid,
            "valid": (
                start_valid
                and data_valid
                and stop_valid
            )
        })

        next_frame_allowed = (
            timestamp + 10 * bit_period_ns
        )

    return frames


# ==================================================
# FUNCTIONAL COVERAGE
# ==================================================

def calculate_coverage(frames):

    valid_values = [
        frame["decimal"]
        for frame in frames
        if frame["valid"]
    ]

    tested = set(valid_values)

    bits = [
        format(value, "08b")
        for value in valid_values
    ]

    zeros = sum(
        word.count("0")
        for word in bits
    )

    ones = sum(
        word.count("1")
        for word in bits
    )

    total_bits = zeros + ones

    pattern_bins = {
        "all_zero": any(
            value == 0x00 for value in valid_values
        ),
        "all_one": any(
            value == 0xFF for value in valid_values
        ),
        "alternating_01": any(
            value == 0x55 for value in valid_values
        ),
        "alternating_10": any(
            value == 0xAA for value in valid_values
        ),
        "mixed_pattern": any(
            value not in (0x00, 0xFF, 0x55, 0xAA)
            for value in valid_values
        )
    }

    covered_bins = sum(pattern_bins.values())

    return {
        "valid_frames": len(valid_values),
        "unique_bytes": len(tested),
        "zero_bits": zeros,
        "one_bits": ones,
        "zero_percent": (
            round(100 * zeros / total_bits, 1)
            if total_bits else 0
        ),
        "one_percent": (
            round(100 * ones / total_bits, 1)
            if total_bits else 0
        ),
        "pattern_bins": pattern_bins,
        "pattern_bins_covered": covered_bins,
        "pattern_bins_total": len(pattern_bins),
        "pattern_coverage_percent": round(
            100 * covered_bins / len(pattern_bins),
            1
        )
    }


# ==================================================
# SIMULATION EXECUTION HELPER
# ==================================================

def execute_simulation(config, timeout=120):

    RESULTS_FILE.unlink(missing_ok=True)
    VCD_FILE.unlink(missing_ok=True)

    env = os.environ.copy()

    env["UART_CLK_FREQ"] = str(config["clock_freq"])
    env["UART_BAUD_RATE"] = str(config["baud_rate"])
    env["UART_TEST_DATA"] = (
        f"0x{config['data_byte']:02X}"
    )

    started = time.perf_counter()

    completed = subprocess.run(
        [
            "make",
            "clean",
            "all",
            f"UART_CLK_FREQ={config['clock_freq']}",
            f"UART_BAUD_RATE={config['baud_rate']}"
        ],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=timeout
    )

    duration = round(
        time.perf_counter() - started,
        3
    )

    results = parse_results()

    success = (
        completed.returncode == 0
        and results["total"] > 0
        and results["failed"] == 0
        and results["passed"] == results["total"]
    )

    return {
        "success": success,
        "returncode": completed.returncode,
        "results": results,
        "stdout": completed.stdout[-20000:],
        "stderr": completed.stderr[-20000:],
        "duration_seconds": duration
    }


# ==================================================
# DASHBOARD ROUTES
# ==================================================

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/status")
def status():

    return jsonify({
        "simulation": parse_results(),
        "history": read_history(),
        "waveform_available": VCD_FILE.exists()
    })


@app.route("/api/waveform")
def waveform():

    waveform_data = parse_vcd()
    history = read_history()

    latest_config = (
        history[0]
        if history
        else None
    )

    frames = decode_uart_frames(
        waveform_data,
        latest_config
    )

    waveform_data["decoder"] = {
        "available": bool(frames),
        "frame_count": len(frames),
        "valid_frames": sum(
            frame["valid"] for frame in frames
        ),
        "invalid_frames": sum(
            not frame["valid"] for frame in frames
        ),
        "frames": frames
    }

    waveform_data["coverage"] = calculate_coverage(frames)

    return jsonify(waveform_data)


# ==================================================
# SINGLE SIMULATION API
# ==================================================

@app.route("/api/run", methods=["POST"])
def run_simulation():

    if not simulation_lock.acquire(blocking=False):
        return jsonify({
            "error": "Another simulation is already running."
        }), 409

    try:

        data = request.get_json(silent=True) or {}
        config = validate_config(data)

        run = execute_simulation(config)

        results = run["results"]

        record = {
            "time": datetime.now().astimezone().isoformat(
                timespec="seconds"
            ),
            "status": (
                "PASS" if run["success"] else "FAIL"
            ),
            "kind": "SINGLE",
            "passed": results["passed"],
            "failed": results["failed"],
            "total": results["total"],
            "data_byte": f"0x{config['data_byte']:02X}",
            "clock_freq": config["clock_freq"],
            "baud_rate": config["baud_rate"]
        }

        save_history(record)

        return jsonify({
            "success": run["success"],
            "returncode": run["returncode"],
            "config": config,
            "results": results,
            "output": run["stdout"],
            "errors": run["stderr"],
            "duration_seconds": run["duration_seconds"],
            "history": read_history(),
            "waveform_available": VCD_FILE.exists()
        })

    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    except subprocess.TimeoutExpired:
        return jsonify({
            "error": "Simulation timed out after 120 seconds."
        }), 504

    except Exception as exc:
        app.logger.exception("Simulation failed")

        return jsonify({
            "error": str(exc)
        }), 500

    finally:
        simulation_lock.release()


# ==================================================
# AUTOMATED REGRESSION CONFIGURATIONS
# ==================================================

REGRESSION_MATRIX = [
    {
        "label": "9600 bps / 0xA5",
        "clock_freq": 50000000,
        "baud_rate": 9600,
        "data_byte": 0xA5
    },
    {
        "label": "19200 bps / 0x3C",
        "clock_freq": 50000000,
        "baud_rate": 19200,
        "data_byte": 0x3C
    },
    {
        "label": "38400 bps / 0x55",
        "clock_freq": 50000000,
        "baud_rate": 38400,
        "data_byte": 0x55
    },
    {
        "label": "57600 bps / 0xAA",
        "clock_freq": 50000000,
        "baud_rate": 57600,
        "data_byte": 0xAA
    },
    {
        "label": "115200 bps / 0xFF",
        "clock_freq": 50000000,
        "baud_rate": 115200,
        "data_byte": 0xFF
    }
]


# ==================================================
# AUTOMATED REGRESSION API
# ==================================================

@app.route("/api/regression", methods=["POST"])
def run_regression():

    if not simulation_lock.acquire(blocking=False):
        return jsonify({
            "error": "A simulation is already running."
        }), 409

    started = time.perf_counter()
    output = []

    try:

        for item in REGRESSION_MATRIX:

            config = {
                "clock_freq": item["clock_freq"],
                "baud_rate": item["baud_rate"],
                "data_byte": item["data_byte"]
            }

            try:

                run = execute_simulation(config)

                results = run["results"]

                passed = run["success"]

                row = {
                    "label": item["label"],
                    "clock_freq": item["clock_freq"],
                    "baud_rate": item["baud_rate"],
                    "data_byte": (
                        f"0x{item['data_byte']:02X}"
                    ),
                    "status": (
                        "PASS" if passed else "FAIL"
                    ),
                    "passed": results["passed"],
                    "failed": results["failed"],
                    "total": results["total"],
                    "duration_seconds": run["duration_seconds"],
                    "detail": (
                        ""
                        if passed
                        else (
                            run["stderr"][-3000:]
                            or run["stdout"][-3000:]
                        )
                    )
                }

            except subprocess.TimeoutExpired:
                row = {
                    "label": item["label"],
                    "clock_freq": item["clock_freq"],
                    "baud_rate": item["baud_rate"],
                    "data_byte": (
                        f"0x{item['data_byte']:02X}"
                    ),
                    "status": "TIMEOUT",
                    "passed": 0,
                    "failed": 0,
                    "total": 0,
                    "duration_seconds": 120,
                    "detail": (
                        "Simulation timed out after 120 seconds."
                    )
                }

            except Exception as exc:
                app.logger.exception(
                    "Regression case failed: %s",
                    item["label"]
                )

                row = {
                    "label": item["label"],
                    "clock_freq": item["clock_freq"],
                    "baud_rate": item["baud_rate"],
                    "data_byte": (
                        f"0x{item['data_byte']:02X}"
                    ),
                    "status": "ERROR",
                    "passed": 0,
                    "failed": 0,
                    "total": 0,
                    "duration_seconds": 0,
                    "detail": str(exc)
                }

            output.append(row)

            # Preserve each case in history.
            save_history({
                "time": datetime.now().astimezone().isoformat(
                    timespec="seconds"
                ),
                "status": row["status"],
                "kind": "REGRESSION_CASE",
                "passed": row["passed"],
                "failed": row["failed"],
                "total": row["total"],
                "data_byte": row["data_byte"],
                "clock_freq": row["clock_freq"],
                "baud_rate": row["baud_rate"]
            })

        passed_runs = sum(
            row["status"] == "PASS"
            for row in output
        )

        failed_runs = len(output) - passed_runs

        elapsed = round(
            time.perf_counter() - started,
            2
        )

        summary = {
            "runs": len(output),
            "passed": passed_runs,
            "failed": failed_runs,
            "pass_rate": round(
                passed_runs * 100 / len(output),
                1
            ),
            "duration_seconds": elapsed,
            "results": output
        }

        # Add a summary history record, preserving the
        # final configuration so its VCD remains decodable.
        final_case = REGRESSION_MATRIX[-1]

        save_history({
            "time": datetime.now().astimezone().isoformat(
                timespec="seconds"
            ),
            "status": (
                "PASS"
                if passed_runs == len(output)
                else "FAIL"
            ),
            "kind": "REGRESSION_SUMMARY",
            "passed": passed_runs,
            "failed": failed_runs,
            "total": len(output),
            "data_byte": (
                f"0x{final_case['data_byte']:02X}"
            ),
            "clock_freq": final_case["clock_freq"],
            "baud_rate": final_case["baud_rate"]
        })

        return jsonify(summary)

    except Exception as exc:
        app.logger.exception("Regression execution failed")

        return jsonify({
            "error": str(exc),
            "partial_results": output
        }), 500

    finally:
        simulation_lock.release()


# ==================================================
# APPLICATION START
# ==================================================

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False
    )
