import { PRESETS, SCENARIOS } from '../src/presets.js';
export default (req,res)=>res.status(200).json({presets:PRESETS,scenarios:SCENARIOS,llm:!!process.env.GEMINI_API_KEY});
