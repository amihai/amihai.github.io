import { sow } from './sow.js';

onmessage = ({ data: [id, density] }) => { const c = sow(id, density); postMessage(c, [c.P.buffer, c.Q.buffer]); };
