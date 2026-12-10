import { useEffect } from "react";
import "./docs.css";

const scaleFormula = "12 + 2*abs(x) - abs(x-2) + abs(x-3) - abs(x-6) - abs(x-7)";
const scaleNotes = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"];
const scaleHeights = [0, 4, 8, 10, 14, 18, 22, 24];

const examples = [
	{
		name: "C MAJOR SCALE",
		beats: 8,
		melody: "(" + scaleFormula + ")",
		trigger: "sin(pi*x)",
		result: "C4, D4, E4, F4, G4, A4, B4, C5 on beats 0 through 7.",
	},
	{
		name: "C MAJOR ARPEGGIO",
		beats: 4,
		melody: "8*x - (x-1+abs(x-1)) - 6*(x-2+abs(x-2))",
		trigger: "sin(pi*x)",
		result: "C4, E4, G4, E4 on beats 0 through 3. Try it over a four-beat C MAJ chord. Change the root to G to play the same shape over G MAJ.",
	},
	{
		name: "OFFBEAT MELODY",
		beats: 4,
		melody: "4*x",
		trigger: "x*(x-1)*(x-2.5)*(x-3.5)",
		result: "C4, D4, F4, G4 at beats 0, 1, 2.5, and 3.5. Each factor in the trigger puts one crossing at a chosen beat.",
	},
	{
		name: "QUARTER-TONE TURN",
		beats: 5,
		melody: "abs(x-2)",
		trigger: "sin(pi*x)",
		result: "C♯4, C4 +50¢, C4, C4 +50¢, C♯4. The line falls toward C and then rises back in quarter-tone steps.",
	},
];

function scrollToSection(section: string) {
	document.getElementById(section)?.scrollIntoView();
}

/** Show the values that the continuous scale curve must hit at whole beats. */
function scaleRow(note: string, beat: number) {
	return (
		<tr key={beat}>
			<td>{beat}</td>
			<td>{note}</td>
			<td>{scaleHeights[beat]}</td>
		</tr>
	);
}

/** Show how to turn a list of notes into an expression using changes of slope. */
function ScaleDerivation() {
	return (
		<section>
			<h3>DERIVE THE C MAJOR FORMULA</h3>
			<p>
				Choose the notes and the beats first. With C4 as the root, count semitones above C4,
				then double each number to get quarter-tone steps. Those are the heights the melody curve needs to hit.
			</p>
			<table>
				<caption>C major scale targets</caption>
				<thead>
					<tr>
						<th scope="col">BEAT</th>
						<th scope="col">NOTE</th>
						<th scope="col">MELODY HEIGHT</th>
					</tr>
				</thead>
				<tbody>
					{scaleNotes.map(scaleRow)}
				</tbody>
			</table>
			<p>
				Connect those points with straight lines. Each whole tone rises 4 quarter-tone steps in a beat.
				The half steps from E to F and B to C rise only 2. The line is flat before beat 0 and after beat 7.
			</p>
			<p>
				To turn a corner at beat a, use a ramp written as (x-a+abs(x-a))/2.
				Before beat a the two terms cancel and give zero. After beat a the ramp equals x-a,
				so it adds one unit of slope. Multiply each ramp by the change of slope you need.
			</p>
			<table>
				<caption>Where the slope changes</caption>
				<thead>
					<tr>
						<th scope="col">BEAT</th>
						<th scope="col">SLOPE CHANGE</th>
						<th scope="col">RAMP MULTIPLIER</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>0</td>
						<td>0 → 4</td>
						<td>+4</td>
					</tr>
					<tr>
						<td>2</td>
						<td>4 → 2</td>
						<td>−2</td>
					</tr>
					<tr>
						<td>3</td>
						<td>2 → 4</td>
						<td>+2</td>
					</tr>
					<tr>
						<td>6</td>
						<td>4 → 2</td>
						<td>−2</td>
					</tr>
					<tr>
						<td>7</td>
						<td>2 → 0</td>
						<td>−2</td>
					</tr>
				</tbody>
			</table>
			<p>
				Add the five weighted ramps. When you expand them, the plain x terms cancel and the constants
				add up to 12. The absolute-value terms mark the five corners, giving the formula below.
			</p>
			<pre>
				<code>{scaleFormula}</code>
			</pre>
			<p>
				At beat 3 the formula gives 10. Ten quarter-tones equal five semitones, so the tool plays F4.
				At beat 7 it gives 24, exactly one octave above C4.
			</p>
			<p>
				To write your own tune, start the formula at your first note’s height. Between each
				pair of notes, divide the change in height by the number of beats between them to find the slope.
				Add a weighted ramp wherever that slope changes.
			</p>
		</section>
	);
}

/** Give each example pasteable expressions and the exact musical result. */
function melodyExample(example: typeof examples[number]) {
	return (
		<article key={example.name} className="docs-example">
			<h4>{example.name}</h4>
			<p>LENGTH · BEATS {example.beats}</p>
			<dl>
				<dt>MELODY FUNCTION</dt>
				<dd>
					<code>{example.melody}</code>
				</dd>
				<dt>TRIGGER FUNCTION</dt>
				<dd>
					<code>{example.trigger}</code>
				</dd>
			</dl>
			<p>{example.result}</p>
		</article>
	);
}

/** Explain the two-function composer, from note placement to export. */
function MelodyDocs() {
	return (
		<section id="docs-melody">
			<h2>FUNCTION MELODY MAKER</h2>
			<p>Use one function to choose when notes start and another to choose their pitches. In both fields, x is time in beats.</p>
			<ol>
				<li>Set TEMPO, LENGTH · BEATS, ROOT NOTE and OCTAVE. An eight-beat phrase can start notes at beat 0 up to just before beat 8.</li>
				<li>Enter a TRIGGER FUNCTION. A note starts whenever its curve crosses zero in either direction. A curve that only touches zero produces no trigger. Use sin(pi*x) for one note per beat or sin(2*pi*x) for two per beat.</li>
				<li>Enter a MELODY FUNCTION. At each trigger the tool reads its height y, rounds it down using floor(y), and moves that many quarter-tones from the root. A constant 0 repeats the root. A constant 2 plays one semitone above it. A height of −0.2 rounds down to −1, one quarter-tone below the root.</li>
				<li>Hover over a graph dot to see its beat and note. Each note lasts up to half a beat and ends sooner if the next trigger or phrase end comes first. Choose PLAY to audition it.</li>
			</ol>
			<p>Type multiplication explicitly, such as 2*x. Powers use ^, π is typed as pi, and functions such as sin, cos, abs and floor take parentheses.</p>
			<p>
				If a phrase falls silent, check that the trigger changes sign and that the melody stays in range at those beats.
				For large curves, 24*x/(1+abs(x)) is an example of a continuous shape that stays within an octave of the root.
			</p>
			<h3>PLAYABLE EXAMPLES</h3>
			<p>Set ROOT NOTE to C, OCTAVE to 4, and TEMPO to 100 BPM. Paste each expression into its named field and set the example’s length.</p>
			<div className="docs-examples">
				{examples.map(melodyExample)}
			</div>
			<ScaleDerivation />
			<h3>ARRANGE AND EXPORT</h3>
			<p>
				Build a backing progression and set both tools to the same BPM. Export your melody and chords,
				then align their starts in your music software. For example, put the arpeggio over C MAJ for
				four beats, then export a G-root version for the next four beats over G MAJ.
			</p>
			<p>
				Download WAV to preserve the built-in sound. Download MIDI to edit notes or choose an instrument
				in your music software. Quarter-tone MIDI uses pitch bends on channel 2, so the receiving
				instrument needs to listen on that channel and respond to pitch bend. The built-in synth plays
				quarter-tones directly.
			</p>
		</section>
	);
}

/** Present documentation for every current tool and the saved-project workflow. */
export function Docs({ page }: { page: string }) {
	useEffect(scrollToSection.bind(null, page.slice(1)), [page]);
	return (
		<main id="docs">
			<h1>DOCS</h1>
			<nav className="docs-contents" aria-label="DOCS CONTENTS">
				<a href="#docs-projects">SAVED PROJECTS</a>
				<a href="#docs-progression">CHORD PROGRESSION MAKER</a>
				<a href="#docs-lookup">CHORD LOOKUP</a>
				<a href="#docs-fourier">FOURIER TRANSFORM SOUND CREATOR</a>
				<a href="#docs-melody">FUNCTION MELODY MAKER</a>
			</nav>
			<section id="docs-projects">
				<h2>SAVED PROJECTS</h2>
				<p>
					Name your chord progression and choose SAVE in the editor. Open SAVED PROJECTS to open,
					rename, or delete it. Saves keep the chords, key, scale, and tempo in this browser on this
					site address. Use the editor’s downloads to take a copy of the music to another device.
				</p>
			</section>
			<section id="docs-progression">
				<h2>CHORD PROGRESSION MAKER</h2>
				<p>
					Choose a KEY, SCALE, and TEMPO. Use ADD CHORD to build from scratch, or select a
					preset in the PROGRESSION LIBRARY and choose INSERT PROGRESSION. Select a chord card
					to change its degree, position, or length. SUGGEST NEXT CHORD lets you audition an idea
					and ADD SUGGESTION inserts it after the selected chord.
				</p>
				<p>
					For a first cadence, set C major and insert the Classic Cadence preset. PLAY sounds V
					followed by I, or G MAJ followed by C MAJ. The tool chooses four voices across the phrase,
					preserves the selected bass inversions, and shows where a voice-leading exception occurs.
					Use DOWNLOAD MIDI for editable notes or DOWNLOAD WAV for rendered audio.
				</p>
				<p>CHORD SCALE is available for V and VII. AEOLIAN uses natural-minor pitches for that chord. In a minor key, DEFAULT raises the leading tone on V.</p>
			</section>
			<section id="docs-lookup">
				<h2>CHORD LOOKUP</h2>
				<p>
					Choose KEY, SCALE, ROMAN NUMERAL, and INVERSION to see an isolated chord on the grand staff.
					The note names are shown bass first. For example, choose C major, I, and TRIAD · 6
					to put E in the bass of C MAJ. Choose PLAY to hear the voicing.
				</p>
				<p>
					Triad figures are ROOT, 6, and 6 4. Seventh-chord figures are 7, 6 5, 4 3, and 2.
					The built-in synth works in the browser. To play through a connected MIDI instrument,
					choose WEB MIDI and select its output.
				</p>
			</section>
			<section id="docs-fourier">
				<h2>FOURIER TRANSFORM SOUND CREATOR</h2>
				<p>
					Draw a shape in one stroke and release to close the loop. The tool fits a chain of
					rotating circles to the outline and assigns each displayed circle a note based on its
					harmonic, rounded to the nearest semitone relative to the chosen root.
				</p>
				<p>
					Try a circle, then CLEAR and try a lopsided loop. PLAY sounds all the displayed notes
					together. Select an individual circle or note to hear it by itself. ROOT NOTE and OCTAVE
					retune the notes. ROTATION SPEED changes the animation and how quickly the sound moves
					left and right.
				</p>
			</section>
			<MelodyDocs />
		</main>
	);
}
