export interface Harmony {
	tones: number[];
	bass: number;
	reference: number[];
	leadingTone: number;
	tonic: number;
}

interface Voicing {
	pitches: number[];
	cost: number;
}

interface Path {
	voicing: Voicing;
	violations: number;
	cost: number;
	previous?: Path;
	transitionViolations: number;
}

const ranges = [[40, 60], [48, 67], [55, 74], [60, 79]];

function pitchClass(pitch: number) {
	return pitch % 12;
}

/** List the chord tones each voice can reach within its SATB range. */
function voicePitches(harmony: Harmony, range: number[], voice: number) {
	const [low, high] = range;
	const tones = voice === 0 ? [harmony.bass] : harmony.tones;
	const pitches = [];
	for (let pitch = low; pitch <= high; pitch++) {
		if (tones.includes(pitchClass(pitch))) pitches.push(pitch);
	}
	return pitches;
}

/** Enumerate ordered voicings while holding the requested inversion and upper-voice spacing. */
function voicings(harmony: Harmony) {
	const [bass, tenor, alto, soprano] = ranges.map(voicePitches.bind(null, harmony));
	const [root, , fifth] = harmony.tones;
	const canOmitFifth = harmony.tones.length === 3 && harmony.bass === root
		&& (fifth - root + 12) % 12 === 7;
	const result: Voicing[] = [];
	for (const b of bass) {
		for (const t of tenor) {
			if (t <= b) continue;
			for (const a of alto) {
				if (a <= t || a - t > 12) continue;
				for (const s of soprano) {
					if (s <= a || s - a > 12) continue;
					const pitches = [b, t, a, s];
					const classes = pitches.map(pitchClass);
					const distinct = new Set(classes);
					const complete = distinct.size === harmony.tones.length;
					if (!complete && !(canOmitFifth && distinct.size === 2
						&& !distinct.has(fifth) && classes.filter(isPitchClass.bind(null, root)).length === 3))
						continue;
					const doubledLeadingTone = classes.filter(isPitchClass.bind(null, harmony.leadingTone)).length > 1;
					if (doubledLeadingTone) continue;
					const cost = (complete ? 0 : 14) + (classes.lastIndexOf(root) !== classes.indexOf(root) ? 0 : 2);
					result.push({ pitches, cost });
				}
			}
		}
	}
	return result;
}

function isPitchClass(target: number, value: number) {
	return target === value;
}

/** Count parallels, exposed outer perfect intervals, overlaps, and unresolved tendency tones. */
function transitionViolations(from: number[], to: number[], harmony: Harmony, next: Harmony) {
	let violations = 0;
	const seventh = harmony.tones[3];
	const changesRoot = harmony.tones[0] !== next.tones[0];
	for (let voice = 0; voice < from.length; voice++) {
		const motion = to[voice] - from[voice];
		const tone = pitchClass(from[voice]);
		if (changesRoot && tone === harmony.leadingTone && next.tones.includes(harmony.tonic) && motion !== 1)
			violations++;
		if (tone === seventh && (changesRoot || !next.tones.includes(seventh)) && motion !== -1 && motion !== -2)
			violations++;
		if (voice > 0 && (to[voice - 1] > from[voice] || to[voice] < from[voice - 1]))
			violations++;
		for (let lower = 0; lower < voice; lower++) {
			const lowerMotion = to[lower] - from[lower];
			if (Math.sign(motion) * Math.sign(lowerMotion) !== 1) continue;
			const interval = (to[voice] - to[lower]) % 12;
			if (interval !== 0 && interval !== 7) continue;
			const previous = (from[voice] - from[lower]) % 12;
			if (previous === interval || (lower === 0 && voice === 3 && Math.abs(motion) > 2))
				violations++;
		}
	}
	return violations;
}

/** Favor common tones and small melodic intervals, especially in the upper voices. */
function movement(from: number[], to: number[]) {
	let cost = 0;
	for (let voice = 0; voice < from.length; voice++) {
		const distance = Math.abs(to[voice] - from[voice]);
		cost += distance * (voice === 0 ? 1 : 2) + Math.max(0, distance - (voice === 0 ? 7 : 4)) ** 2;
	}
	return cost;
}

function betterPath(candidate: Path, best: Path) {
	return candidate.violations < best.violations
		|| (candidate.violations === best.violations && candidate.cost < best.cost);
}

/** Find the best whole-progression path, ranking rule violations before movement. */
export function voiceProgression(harmonies: Harmony[]) {
	let paths: Path[] = [];
	const candidates = new Map<string, Voicing[]>();
	for (const [index, harmony] of harmonies.entries()) {
		const key = [harmony.bass, harmony.leadingTone, ...harmony.tones].join(",");
		let options = candidates.get(key);
		if (!options) {
			options = voicings(harmony);
			candidates.set(key, options);
		}
		if (!options.length) throw new Error(`No SATB voicing for chord ${index + 1}.`);
		const next: Path[] = [];
		for (const voicing of options) {
			let best: Path | undefined;
			for (const previous of paths) {
				const from = previous.voicing.pitches;
				const to = voicing.pitches;
				const violationsAtChord = transitionViolations(from, to, harmonies[index - 1], harmony);
				const violations = previous.violations + violationsAtChord;
				if (best && violations > best.violations) continue;
				const path = {
					voicing, previous, transitionViolations: violationsAtChord, violations,
					cost: previous.cost + voicing.cost + movement(from, to),
				};
				if (!best || betterPath(path, best)) best = path;
			}
			next.push(best ?? {
				voicing, violations: 0, transitionViolations: 0,
				cost: voicing.cost + movement(harmony.reference, voicing.pitches),
			});
		}
		paths = next;
	}
	let best: Path | undefined;
	for (const path of paths) {
		if (!best || betterPath(path, best)) best = path;
	}
	const pitches: number[][] = [];
	const exceptions: number[] = [];
	for (let path = best; path; path = path.previous) {
		if (path.transitionViolations) exceptions.push(harmonies.length - pitches.length);
		pitches.push(path.voicing.pitches);
	}
	return { pitches: pitches.reverse(), exceptions: exceptions.reverse() };
}
