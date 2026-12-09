import { Component, type ChangeEvent } from "react";
import {
	chordSteps, hasQuarterTones, midiNote, quarterToneChannel, quarterToneSetup, resetQuarterToneBend,
	type Chord, type PerformanceStep,
} from "./music";

interface Props {
	item?: Chord;
	steps?: PerformanceStep[];
	bpm?: number;
	onTransport?: (playing: boolean, index: number) => void;
	keyIndex: number;
	mode: number;
	volume: number;
}

interface State {
	outputs: MIDIOutput[];
	selected: string;
	message: string;
	playing: boolean;
}

function outputOption(output: MIDIOutput) {
	return (
		<option key={output.id} value={output.id}>
			{output.name || output.id}
		</option>
	);
}

/** Audition the lookup voicing through a user-selected system MIDI port. */
export class MidiAudition extends Component<Props, State> {
	state: State = {
		outputs: [],
		selected: "",
		message: "REQUESTING MIDI ACCESS…",
		playing: false,
	};
	private access?: MIDIAccess;
	private active?: { output: MIDIOutput; notes: number[]; microtonal: boolean };
	private timer?: number;
	private mounted = false;

	componentDidMount() {
		this.mounted = true;
		void this.connect();
	}

	/** Release sounding notes when the user changes the chord or volume. */
	componentDidUpdate(previous: Props) {
		if (
			previous.item !== this.props.item || previous.steps !== this.props.steps ||
			previous.bpm !== this.props.bpm ||
			previous.mode !== this.props.mode ||
			previous.keyIndex !== this.props.keyIndex
		)
			this.stop();
		else if (this.active && previous.volume !== this.props.volume)
			this.applyVolume(this.active.output, this.active.microtonal);
	}

	componentWillUnmount() {
		this.mounted = false;
		this.access?.removeEventListener("statechange", this.refresh);
		this.stop();
	}

	level() {
		return Math.round((this.props.volume * 127) / 100);
	}

	applyVolume(output: MIDIOutput, microtonal: boolean) {
		output.send([0xb0, 7, this.level()]);
		if (microtonal) output.send([0xb0 | quarterToneChannel, 7, this.level()]);
	}

	/** Request ordinary MIDI access, including software synth ports where supported. */
	async connect() {
		try {
			if (!navigator.requestMIDIAccess)
				throw new Error(
					"WEB MIDI REQUIRES A SUPPORTED BROWSER AND HTTPS OR LOCALHOST.",
				);
			const options = { software: true, sysex: false };
			const access = await navigator.requestMIDIAccess(options);
			if (!this.mounted) return;
			this.access = access;
			access.addEventListener("statechange", this.refresh);
			this.refresh();
		} catch (error) {
			if (this.mounted)
				this.setState({
					message:
						error instanceof Error
							? error.message.toUpperCase()
							: "MIDI ACCESS UNAVAILABLE.",
				});
		}
	}

	/** Retain the chosen output while it remains connected. */
	refresh = () => {
		const outputs: MIDIOutput[] = [];
		this.access?.outputs.forEach(collectConnected.bind(null, outputs));
		const selected = outputs.some(this.isSelected)
			? this.state.selected
			: (outputs[0]?.id ?? "");
		if (this.active && this.active.output.id !== selected) this.stop();
		this.setState({
			outputs,
			selected,
			message: outputs.length ? "" : "NO MIDI OUTPUTS AVAILABLE.",
		});
	};

	isSelected = (output: MIDIOutput) => output.id === this.state.selected;

	select = (event: ChangeEvent<HTMLSelectElement>) => {
		this.stop();
		this.setState({ selected: event.currentTarget.value });
	};

	/** Cancel the duration timer and release each sounding note. */
	stop = () => {
		window.clearTimeout(this.timer);
		const active = this.active;
		this.active = undefined;
		if (active && this.mounted) this.props.onTransport?.(false, -1);
		if (active?.output.state === "connected") {
			for (const pitch of active.notes) active.output.send(midiNote(pitch, false));
			if (active.microtonal) active.output.send(resetQuarterToneBend);
		}
		if (this.mounted && this.state.playing) this.setState({ playing: false });
	};

	play = () => {
		if (this.props.steps) this.playSteps(this.props.steps, this.props.bpm ?? 100, false);
		else if (this.props.item)
			this.playSteps(chordSteps([this.props.item], this.props.keyIndex, this.props.mode), 100, false);
	};

	/** Start a timed sequence, including silent steps between function triggers. */
	playSteps(items: PerformanceStep[], bpm: number, mark: boolean) {
		this.stop();
		const output = this.access?.outputs.get(this.state.selected);
		if (!output || !items.length) return;
		this.playStep(output, items, bpm, mark, 0, performance.now(), hasQuarterTones(items));
	}

	/** Release the previous chord before sounding the next, including repeated pitches. */
	playStep(output: MIDIOutput, items: PerformanceStep[], bpm: number, mark: boolean, index: number, start: number, microtonal: boolean) {
		try {
			if (index === items.length) {
				this.stop();
				return;
			}
			const item = items[index];
			if (this.active)
				for (const pitch of this.active.notes) output.send(midiNote(pitch, false));
			const notes = item.pitches;
			const end = start + item.beats * 60000 / bpm;
			this.active = { output, notes, microtonal };
			if (index === 0) {
				this.applyVolume(output, microtonal);
				if (microtonal) {
					for (const message of quarterToneSetup) output.send(message);
				}
			}
			for (const pitch of notes) output.send(midiNote(pitch, true));
			this.timer = window.setTimeout(this.playStep.bind(this, output, items, bpm, mark, index + 1, end, microtonal), Math.max(0, end - performance.now()));
			this.props.onTransport?.(true, mark ? index : -1);
			this.setState({ playing: true, message: "" });
		} catch {
			this.stop();
			this.setState({ message: "COULD NOT PLAY THROUGH THIS MIDI OUTPUT." });
		}
	}

	/** Show device availability and controls for the active MIDI output. */
	render() {
		return (
			<>
				<label>
					MIDI OUTPUT
					<select
						value={this.state.selected}
						onChange={this.select}
						disabled={!this.state.outputs.length}
					>
						{this.state.outputs.map(outputOption)}
					</select>
				</label>
				{(this.props.item || this.props.steps) && <button
					disabled={!this.state.selected || this.props.steps?.length === 0}
					onClick={this.state.playing ? this.stop : this.play}
				>
					{this.state.playing ? "STOP" : "PLAY"}
				</button>}
				{this.state.message && <p role="status">{this.state.message}</p>}
			</>
		);
	}
}

function collectConnected(outputs: MIDIOutput[], output: MIDIOutput) {
	if (output.state === "connected") outputs.push(output);
}
