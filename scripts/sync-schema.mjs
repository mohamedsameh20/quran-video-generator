// Copies the lists that live in shared/reel.js (fonts, beds, reverbs, particles) into
// shared/reel.schema.json and adds the newer audio and effects fields. Run after changing them.
import { readFileSync, writeFileSync } from 'node:fs';
import { AUDIO_BEDS, FONTS, PARTICLES, REVERBS, defaultReel } from '../shared/reel.js';

const file = new URL('../shared/reel.schema.json', import.meta.url);
const schema = JSON.parse(readFileSync(file, 'utf8'));
const d = defaultReel();
const P = schema.properties;
P.text.properties.font.enum = FONTS.map((f) => f.family);
const bed = P.audio.properties.bed;
bed.description = 'Under the voice: generated noise (rain, pink, brown, white) or a recorded CC0 nature loop (rain-light, waves, birds…). Keep it barely audible (0.03–0.08). No music.';
bed.properties.type.enum = AUDIO_BEDS;
P.audio.properties.reverb = {
	type: 'object',
	description: 'Space around the recitation. Subtle: mix 0.15–0.3; mosque or hall suit slow recitation.',
	properties: {
		type: { enum: Object.keys(REVERBS), default: 'none' },
		mix: { type: 'number', minimum: 0, maximum: 1, default: d.audio.reverb.mix }
	}
};
const num = (min, max, def, description) => ({ type: 'number', minimum: min, maximum: max, default: def, ...(description ? { description } : {}) });
const color = (def) => ({ type: 'string', pattern: '^#[0-9a-fA-F]{6}$', default: def });
const fx = d.effects;
Object.assign(P.effects.properties, {
	particles: {
		type: 'object',
		description: 'Weather or light particles over the picture, under the text.',
		properties: {
			type: { enum: Object.keys(PARTICLES), default: 'none' },
			amount: num(0, 1, fx.particles.amount),
			size: num(0.3, 3, fx.particles.size),
			speed: num(0, 3, fx.particles.speed),
			color: color(fx.particles.color)
		}
	},
	lightLeak: { type: 'object', description: 'Warm drifting light.', properties: { amount: num(0, 1, 0), color: color(fx.lightLeak.color), speed: num(0, 3, 1) } },
	rays: { type: 'object', description: 'Sun rays from the top left.', properties: { amount: num(0, 1, 0), angle: num(-40, 60, fx.rays.angle) } },
	fog: num(0, 1, 0, 'Low drifting mist.'),
	bloom: num(0, 1, 0, 'Soft glow of the bright parts of the photo.'),
	flicker: num(0, 1, 0, 'Old-film brightness flicker.'),
	letterbox: num(0, 1, 0, 'Cinema bars: 1 = 12% of the height top and bottom.')
});
writeFileSync(file, JSON.stringify(schema, null, '\t') + '\n');
console.log('schema synced');
