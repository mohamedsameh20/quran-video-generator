import { mount } from 'svelte';
import Design from './Design.svelte';
import './app.css';

mount(Design, { target: /** @type {HTMLElement} */ (document.getElementById('app')) });
