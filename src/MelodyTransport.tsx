import { Component, useMemo, type ChangeEvent } from "react";
import { MidiAudition } from "./MidiAudition";
import { download, sequenceMidi, sequenceSamples, wave, type PerformanceStep } from "./music";
import type { MelodyNote } from "./functionMelody";

interface Props {
	notes: readonly MelodyNote[];
	beats: number;
	bpm: number;
	volume: number;
	onBeat?: (beat: number | null) => void;
}

/** Preserve leading, intervening and trailing silence in playback and both file formats. */
function melodySteps(notes: readonly MelodyNote[], beats: number) {
	const steps: PerformanceStep[] = [];
	if (!notes.length) return steps;
	let end = 0;
	for (const note of notes) {
		if (note.beat > end) steps.push({ beats: note.beat - end, pitches: [] });
		steps.push({ beats: note.duration, pitches: [note.pitch] });
		end = note.beat + note.duration;
	}
	if (beats > end) steps.push({ beats: beats - end, pitches: [] });
	return steps;
}

/** Keep the same performance attached to the MIDI port while the graph playhead updates. */
export function MelodyTransport(props: Props) {
	const { notes, beats } = props;
	const steps = useMemo(melodySteps.bind(null, notes, beats), [notes, beats]);
	return <TransportControls {...props} steps={steps} />;
}

class TransportControls extends Component<Props & { steps: PerformanceStep[] }> {
	state = { midi: false, playing: false, message: "" };
	private audio?: AudioContext;
	private gain?: GainNode;
	private source?: AudioBufferSourceNode;
	private frame = 0;
	private revision = 0;
	private startTime: number | null = null;

	/** End outdated audio and apply volume changes to the current playback. */
	componentDidUpdate(previous: Props & { steps: PerformanceStep[] }) {
		if (previous.steps !== this.props.steps || previous.bpm !== this.props.bpm) this.stop();
		if (this.audio && this.gain && previous.volume !== this.props.volume)
			this.gain.gain.setTargetAtTime(this.props.volume / 100, this.audio.currentTime, 0.01);
	}

	componentWillUnmount() {
		this.release();
		if (this.audio) void this.audio.close();
	}

	/** Invalidate pending audio resumes and release the buffer and animation. */
	private release() {
		this.revision++;
		cancelAnimationFrame(this.frame);
		this.startTime = null;
		if (this.source) {
			this.source.onended = null;
			this.source.stop();
			this.source.disconnect();
			this.source = undefined;
		}
	}

	stop = () => {
		this.release();
		this.props.onBeat?.(null);
		this.setState({ playing: false });
	};

	selectEngine = (event: ChangeEvent<HTMLSelectElement>) => {
		this.stop();
		this.setState({ midi: event.currentTarget.value === "midi", message: "" });
	};

	/** Follow the audio clock for synthesis and the performance clock for external MIDI. */
	mark = () => {
		if (this.startTime === null) return;
		const now = this.state.midi ? performance.now() / 1000 : this.audio!.currentTime;
		const beat = Math.max(0, (now - this.startTime) * this.props.bpm / 60);
		this.props.onBeat?.(Math.min(this.props.beats, beat));
		this.frame = requestAnimationFrame(this.mark);
	};

	/** Follow the MIDI transport across all note and rest boundaries. */
	midiTransport = (playing: boolean) => {
		if (!playing) this.stop();
		else if (this.startTime === null) {
			this.startTime = performance.now() / 1000;
			this.mark();
		}
	};

	/** Play the same finite PCM performance that is written to the WAV file. */
	play = async () => {
		this.release();
		const revision = this.revision;
		try {
			this.audio ??= new AudioContext();
			await this.audio.resume();
			if (revision !== this.revision) return;
			const data = sequenceSamples(this.props.steps, this.props.bpm, 0.25);
			const buffer = this.audio.createBuffer(1, data.length, 22050);
			buffer.copyToChannel(data, 0);
			if (!this.gain) {
				this.gain = this.audio.createGain();
				this.gain.connect(this.audio.destination);
			}
			this.gain.gain.value = this.props.volume / 100;
			this.source = this.audio.createBufferSource();
			this.source.buffer = buffer;
			this.source.connect(this.gain);
			this.source.onended = this.stop;
			this.startTime = this.audio.currentTime;
			this.source.start(this.startTime);
			this.setState({ playing: true, message: "" });
			this.mark();
		} catch {
			if (revision !== this.revision) return;
			this.stop();
			this.setState({ message: "AUDIO COULD NOT BE PLAYED." });
		}
	};

	/** Export the current phrase with the same timing and pitch as its audition. */
	exportFile = (event: React.MouseEvent<HTMLButtonElement>) => {
		const { steps, bpm } = this.props;
		if (event.currentTarget.value === "midi")
			download(sequenceMidi(steps, bpm), "mid", "audio/midi", "function-melody");
		else
			download(wave(sequenceSamples(steps, bpm, 0.25)), "wav", "audio/wav", "function-melody");
	};

	/** Present playback and file controls using the other composition tools' labels. */
	render() {
		const { steps, bpm, volume } = this.props;
		return (
			<footer>
				<label>
					PLAYBACK ENGINE
					<select onChange={this.selectEngine} value={this.state.midi ? "midi" : "builtin"}>
						<option value="builtin">BUILT-IN SYNTH</option>
						<option value="midi">WEB MIDI</option>
					</select>
				</label>
				{this.state.midi ? (
					<MidiAudition steps={steps} bpm={bpm} keyIndex={0} mode={0} volume={volume} onTransport={this.midiTransport} />
				) : (
					<button disabled={!steps.length} onClick={this.state.playing ? this.stop : this.play}>
						{this.state.playing ? "STOP" : "PLAY"}
					</button>
				)}
				<button disabled={!steps.length} value="midi" onClick={this.exportFile}>DOWNLOAD MIDI</button>
				<button disabled={!steps.length} value="wav" onClick={this.exportFile}>DOWNLOAD WAV</button>
				{this.state.message && <p role="status">{this.state.message}</p>}
			</footer>
		);
	}
}
