export interface MelodyNote {
	beat: number;
	duration: number;
	pitch: number;
}

type Expression = number | "x" | { op: string; left: Expression; right?: Expression };
type Formula = (x: number) => number;

const functions = new Map<string, Formula>([
	["sin", Math.sin], ["cos", Math.cos], ["tan", Math.tan], ["abs", Math.abs],
	["sqrt", Math.sqrt], ["log", Math.log], ["ln", Math.log], ["exp", Math.exp],
	["floor", Math.floor], ["ceil", Math.ceil], ["round", Math.round], ["sign", Math.sign],
	["asin", Math.asin], ["acos", Math.acos], ["atan", Math.atan],
]);

/** Tokenize a small arithmetic language, rejecting unknown characters and excessive input. */
function tokenize(source: string) {
	if (source.length > 512) throw new Error("Keep each function under 513 characters.");
	const text = source.toLowerCase().replaceAll("π", "pi");
	const pattern = /\s+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z]+|\*\*|[()+\-*/^]/gy;
	const tokens: string[] = [];
	let index = 0;
	while (index < text.length) {
		const token = pattern.exec(text);
		if (!token) throw new Error("Unexpected character in function.");
		if (token[0].trim()) tokens.push(token[0]);
		index = pattern.lastIndex;
	}
	if (!tokens.length) throw new Error("Enter a function of x.");
	if (tokens.length > 128) throw new Error("Use a shorter function.");
	return tokens;
}

function precedence(token: string | undefined) {
	if (token === "^" || token === "**") return 3;
	if (token === "*" || token === "/") return 2;
	return token === "+" || token === "-" ? 1 : 0;
}

class Parser {
	private index = 0;
	constructor(private tokens: string[]) {}

	/** Parse the full expression and require each token to have been consumed. */
	parse() {
		const expression = this.binary(1);
		if (this.index !== this.tokens.length) throw new Error("Use an operator between terms.");
		return expression;
	}

	/** Parse infix arithmetic, with powers right associative. */
	private binary(minimum: number): Expression {
		let left = this.prefix();
		while (precedence(this.tokens[this.index]) >= minimum) {
			const op = this.tokens[this.index++];
			const rank = precedence(op);
			const right = this.binary(rank === 3 ? rank : rank + 1);
			left = { op, left, right };
		}
		return left;
	}

	/** Parse numbers, variables, grouped expressions, signs and whitelisted function calls. */
	private prefix(): Expression {
		const token = this.tokens[this.index++];
		if (!token) throw new Error("Expected a number, x, or a function.");
		if (token === "-" || token === "+") return { op: token === "-" ? "neg" : "pos", left: this.binary(3) };
		if (token === "(") return this.group();
		if (token === "x") return token;
		if (token === "e") return Math.E;
		if (token === "pi") return Math.PI;
		if (/^[.\d]/.test(token)) {
			const value = Number(token);
			if (!Number.isFinite(value)) throw new Error("Numeric constants must be finite.");
			return value;
		}
		if (!functions.has(token)) throw new Error("Unknown term: " + token);
		if (this.tokens[this.index++] !== "(") throw new Error("Use parentheses after " + token + ".");
		return { op: token, left: this.group() };
	}

	/** Read a parenthesized expression after consuming its opening delimiter. */
	private group() {
		const result = this.binary(1);
		if (this.tokens[this.index++] !== ")") throw new Error("Missing closing parenthesis.");
		return result;
	}
}

/** Evaluate the parsed arithmetic tree without invoking supplied code. */
function evaluate(expr: Expression, x: number): number {
	if (typeof expr === "number") return expr;
	if (expr === "x") return x;
	const left = evaluate(expr.left, x);
	if (expr.right === undefined) {
		if (expr.op === "neg") return -left;
		if (expr.op === "pos") return left;
		return functions.get(expr.op)!(left);
	}
	const right = evaluate(expr.right, x);
	switch (expr.op) {
		case "+": return left + right;
		case "-": return left - right;
		case "/": return left / right;
		case "*": return left * right;
		default: return left ** right;
	}
}

export function parseExpression(source: string): Formula {
	return evaluate.bind(null, new Parser(tokenize(source)).parse());
}

const samplesPerBeat = 256;

/** Refine a sign-changing interval by bisection, rejecting nonfinite evaluations. */
function bisect(fn: Formula, left: number, right: number, initial: number) {
	for (let i = 0; i < 45; i++) {
		const mid = (left + right) / 2;
		const value = fn(mid);
		if (!Number.isFinite(value)) return NaN;
		if (value === 0) return mid;
		if (Math.sign(value) === Math.sign(initial)) left = mid;
		else right = mid;
	}
	return (left + right) / 2;
}

/** Require opposite signs approaching zero on both sides, excluding touches, steps and poles. */
function crosses(fn: Formula, x: number) {
	const wide = 1 / (samplesPerBeat * 8);
	const narrow = wide / 4096;
	const a = fn(x - narrow);
	const b = fn(x + narrow);
	const outerA = fn(x - wide);
	const outerB = fn(x + wide);
	return [a, b, outerA, outerB].every(Number.isFinite)
		&& Math.sign(a) * Math.sign(b) === -1
		&& Math.abs(a) < 0.9 * Math.abs(outerA)
		&& Math.abs(b) < 0.9 * Math.abs(outerB);
}

/** Find resolvable zero crossings over the half-open beat range, including a crossing at zero. */
function crossingBeats(fn: Formula, beats: number) {
	const times: number[] = [];
	let previous = fn(0);
	for (let i = 0; i <= beats * samplesPerBeat; i++) {
		const x = i / samplesPerBeat;
		const y = fn(x);
		let candidate = NaN;
		if (y === 0) candidate = x;
		else if (i && Number.isFinite(previous) && Number.isFinite(y) && Math.sign(previous) * Math.sign(y) === -1)
			candidate = bisect(fn, x - 1 / samplesPerBeat, x, previous);
		if (Number.isFinite(candidate) && crosses(fn, candidate)) {
			const time = Math.round(candidate * 1e10) / 1e10;
			if (time < beats && times[times.length - 1] !== time) times.push(time);
		}
		previous = y;
	}
	return times;
}

/** Evaluate melody height at each trigger crossing and gate notes for at most half a beat. */
export function generateFunctionMelody(melody: string, trigger: string, beats: number, rootMidi: number): MelodyNote[] {
	if (!Number.isInteger(beats) || beats < 1 || beats > 32) throw new Error("Choose 1 to 32 beats.");
	if (!Number.isInteger(rootMidi) || rootMidi < 0 || rootMidi > 127) throw new Error("Choose a MIDI root from 0 to 127.");
	const pitchAt = parseExpression(melody);
	const times = crossingBeats(parseExpression(trigger), beats);
	const notes: MelodyNote[] = [];
	for (const [i, beat] of times.entries()) {
		const pitch = rootMidi + Math.floor(pitchAt(beat)) / 2;
		if (!Number.isFinite(pitch) || pitch < 0 || pitch >= 128) continue;
		const duration = Math.min(0.5, (times[i + 1] ?? beats) - beat);
		notes.push({ beat, duration, pitch });
	}
	return notes;
}
