import { Component, PureComponent, type ChangeEvent } from "react";
import { generateFunctionMelody, parseExpression, type MelodyNote } from "./functionMelody";
import { MelodyTransport } from "./MelodyTransport";
import { roots } from "./music";
import "./functionMelody.css";

const defaults = {
	melody: "2*sin(pi*x/4)",
	trigger: "sin(pi*x)",
	beats: "8",
	bpm: "100",
	pitch: "0",
	octave: "4",
};

type Settings = typeof defaults;
type Equation = (beat: number) => number;

interface Plot {
	path: string;
	extent: number;
	equation: Equation;
}

interface Formula {
	plot: Plot | null;
	error: string;
}

function vertical(value: number, extent: number) {
	return 50 - (value / extent) * 44;
}

/** Sample finite sections of a function and leave gaps outside its domain. */
function makePlot(equation: Equation, beats: number): Plot {
	const samples = [];
	const resolution = 512;
	let extent = 0;
	for (let i = 0; i <= resolution; i++) {
		const value = equation(beats * i / resolution);
		samples.push(value);
		if (Number.isFinite(value)) extent = Math.max(extent, Math.abs(value));
	}
	extent ||= 1;
	const segments = [];
	let continuous = false;
	for (const [i, value] of samples.entries()) {
		if (Number.isFinite(value))
			segments.push(`${continuous ? "L" : "M"}${100 * i / resolution} ${vertical(value, extent)}`);
		continuous = Number.isFinite(value);
	}
	return { path: segments.join(" "), extent, equation };
}

function errorText(error: unknown) {
	return error instanceof Error ? error.message : "INVALID EXPRESSION.";
}

/** Keep the other graph visible when one expression is incomplete. */
function readFormula(source: string, beats: number): Formula {
	try {
		const equation = parseExpression(source);
		return { plot: beats ? makePlot(equation, beats) : null, error: "" };
	} catch (error) {
		return { plot: null, error: errorText(error) };
	}
}

/** Prepare the two plots and one shared sequence when the musician edits a field. */
function preview(settings: Settings) {
	const length = Number(settings.beats);
	const beats = Number.isInteger(length) && length >= 1 && length <= 32 ? length : 0;
	const melody = readFormula(settings.melody, beats);
	const trigger = readFormula(settings.trigger, beats);
	let notes: MelodyNote[] = [];
	let error = "";
	if (!beats) error = "ENTER A LENGTH FROM 1 TO 32 WHOLE BEATS.";
	else if (melody.plot && trigger.plot) {
		try {
			const root = (Number(settings.octave) + 1) * 12 + Number(settings.pitch);
			notes = generateFunctionMelody(settings.melody, settings.trigger, beats, root);
			if (!notes.length) error = "NO PLAYABLE TRIGGER CROSSINGS IN THIS PHRASE.";
		} catch (cause) {
			error = errorText(cause);
		}
	}
	const tempo = Number(settings.bpm);
	const bpm = Number.isInteger(tempo) && tempo >= 40 && tempo <= 240 ? tempo : 0;
	if (!bpm) error = "ENTER A TEMPO FROM 40 TO 240 BPM.";
	return { beats, bpm, melody, trigger, notes, error };
}

const noNotes: MelodyNote[] = [];

function pitchOption(pitch: string, index: number) {
	return <option key={pitch} value={index}>{pitch}</option>;
}

function octaveOption(octave: number) {
	return <option key={octave} value={octave}>{octave}</option>;
}

const pitchOptions = roots.map(pitchOption);
const octaveOptions = [0, 1, 2, 3, 4, 5, 6, 7].map(octaveOption);

function shortNumber(value: number) {
	return Number(value.toPrecision(3)).toString();
}

interface GraphProps {
	plot: Plot;
	beats: number;
	notes: MelodyNote[];
	trigger: boolean;
}

/** Render the sampled curve and event dots independently of the moving playhead. */
class FunctionGraph extends PureComponent<GraphProps> {
	/** Mark the exact trigger beat and expose the quantized note in the tooltip. */
	dot = (note: MelodyNote) => {
		const { plot, beats, trigger } = this.props;
		const value = trigger ? 0 : plot.equation(note.beat);
		const semitone = Math.floor(note.pitch);
		const pitch = roots[semitone % 12] + (Math.floor(semitone / 12) - 1)
			+ (note.pitch === semitone ? "" : " +50¢");
		return (
			<circle key={note.beat} className="function-event" cx={`${100 * note.beat / beats}%`}
				cy={`${vertical(value, plot.extent)}%`} r={3.5}>
				<title>{`BEAT ${shortNumber(note.beat)} · ${pitch}`}</title>
			</circle>
		);
	};

	/** Show both graphs on the same beat grid, each with its own labeled vertical scale. */
	render() {
		const { plot, beats, notes, trigger } = this.props;
		const ticks = [];
		const labels = [];
		const step = Math.max(1, Math.ceil(beats / 4));
		for (let beat = 0; beat <= beats; beat = Math.min(beat + step, beats)) {
			const x = `${100 * beat / beats}%`;
			ticks.push(<line key={beat} className="function-grid" x1={x} x2={x} y1="0" y2="100%" />);
			labels.push(<span key={beat} style={{ left: x }}>{beat}</span>);
			if (beat === beats) break;
		}
		return (
			<>
				<div className="function-y-labels" aria-hidden="true">
					<span>{shortNumber(plot.extent)}</span>
					<span>0</span>
					<span>{shortNumber(-plot.extent)}</span>
				</div>
				<svg className="function-series" role="img"
					aria-label={`${trigger ? "TRIGGER" : "MELODY"} GRAPH, BEATS 0 TO ${beats}, ${notes.length} NOTE EVENTS`}>
					{ticks}
					<line className="function-zero" x1="0" x2="100%" y1="50%" y2="50%" />
					<svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
						<path className="function-line" d={plot.path} />
					</svg>
					{notes.map(this.dot)}
				</svg>
				<div className="function-ticks" aria-hidden="true">{labels}</div>
			</>
		);
	}
}

interface State {
	settings: Settings;
	result: ReturnType<typeof preview>;
	playhead: number | null;
}

export class FunctionMelodyMaker extends Component<{ volume: number }, State> {
	state: State = { settings: defaults, result: preview(defaults), playhead: null };

	change = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
		const settings = { ...this.state.settings, [event.currentTarget.name]: event.currentTarget.value };
		this.setState({ settings, result: preview(settings), playhead: null });
	};

	mark = (playhead: number | null) => this.setState({ playhead });

	/** Pair each editable expression with its own graph and validation message. */
	formula(name: "melody" | "trigger") {
		const { settings, result, playhead } = this.state;
		const { plot, error } = result[name];
		return (
			<section className="function-panel">
				<label>
					{name.toUpperCase()} FUNCTION
					<input name={name} value={settings[name]} onChange={this.change}
						autoComplete="off" autoCapitalize="none" spellCheck={false}
						aria-invalid={!!error} aria-describedby={`${name}-help`} />
				</label>
				<p id={`${name}-help`}>
					{name === "melody" ? "Use x for time in beats. At each trigger, floor(y) gives the pitch offset in quarter-tones from the root. Two quarter-tones make one semitone." : "A note starts when the trigger crosses zero in either direction."}
				</p>
				{error && (
					<p role="status">{error}</p>
				)}
				{plot && (
					<div className="function-graph">
						<FunctionGraph plot={plot} beats={result.beats} notes={result.notes} trigger={name === "trigger"} />
						{playhead !== null && (
							<span className="function-playhead" aria-hidden="true"
								style={{ left: `${100 * playhead / result.beats}%` }} />
						)}
					</div>
				)}
				{plot && (
					<div className="function-axis">BEATS</div>
				)}
			</section>
		);
	}

	/** Display the phrase settings, aligned graphs and shared playback/export transport. */
	render() {
		const { settings, result } = this.state;
		return (
			<main id="function-melody">
				<h1>FUNCTION MELODY MAKER</h1>
				<div className="controls">
					<label>
						TEMPO · BPM
						<input type="number" name="bpm" min={40} max={240} value={settings.bpm} onChange={this.change} />
					</label>
					<label>
						LENGTH · BEATS
						<input type="number" name="beats" min={1} max={32} value={settings.beats} onChange={this.change} />
					</label>
					<label>
						ROOT NOTE
						<select name="pitch" value={settings.pitch} onChange={this.change}>
							{pitchOptions}
						</select>
					</label>
					<label>
						OCTAVE
						<select name="octave" value={settings.octave} onChange={this.change}>
							{octaveOptions}
						</select>
					</label>
				</div>
				{this.formula("melody")}
				{this.formula("trigger")}
				{result.error && (
					<p role="status">{result.error}</p>
				)}
				<MelodyTransport notes={result.bpm ? result.notes : noNotes} beats={result.beats}
					bpm={result.bpm} volume={this.props.volume} onBeat={this.mark} />
			</main>
		);
	}
}
