// /**
//  * ContextLoader — fetches runtime context files from the local API server
//  * (guard_rails.md, skills.md, available_api.md, ai-plugin-context) before
//  * any user query is processed. The loaded content is then injected into the
//  * Planner's system prompt so every LLM call is scope-aware from the start.
//  */

// export interface RuntimeContext {
//   guardRails: string;
//   skills: string;
//   //availableApi: string;
//   pluginContext: string;
//   loadedAt: number;
// }

// export interface ContextFile {
//   key: keyof Omit<RuntimeContext, 'loadedAt'>;
//   path: string;
//   label: string;
// }

// export const CONTEXT_FILES: ContextFile[] = [
//   { key: 'guardRails',   path: '/guard_rails.md',    label: 'guard_rails.md' },
//   { key: 'skills',       path: '/skills.md',          label: 'skills.md' },
//   // { key: 'availableApi', path: '/available_api.md',   label: 'available_api.md' },
//   { key: 'pluginContext', path: '/ai-plugin-context', label: 'ai-plugin-context' },
// ];

// const BASE_URL = 'http://localhost:8080';
// const FETCH_TIMEOUT_MS = 10_000;

// async function fetchText(path: string): Promise<string> {
//   const controller = new AbortController();
//   const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
//   try {
//     const response = await fetch(`${BASE_URL}${path}`, { signal: controller.signal });
//     if (!response.ok) {
//       throw new Error(`HTTP ${response.status}: ${response.statusText}`);
//     }
//     return await response.text();
//   } finally {
//     clearTimeout(timeout);
//   }
// }

// /**
//  * Loads all context files from the API server.
//  * @param onProgress Called for each file as it transitions through states.
//  * @returns Fully populated RuntimeContext (empty strings for failed fetches).
//  */
// export async function loadRuntimeContext(
//   onProgress?: (file: ContextFile, status: 'loading' | 'done' | 'error') => void,
// ): Promise<RuntimeContext> {
//   const startTime = Date.now();
//   const context: RuntimeContext = {
//     guardRails: '',
//     skills: '',
//     //availableApi: '',
//     pluginContext: '',
//     loadedAt: Date.now(),
//   };

//   for (const file of CONTEXT_FILES) {
//     onProgress?.(file, 'loading');
//     try {
//       context[file.key] = await fetchText(file.path);
//       onProgress?.(file, 'done');
//     } catch (error) {
//       console.error(`[ContextLoader] Failed to load ${file.label}:`, error);
//       onProgress?.(file, 'error');
//     }
//   }

//   // Ensure loader stays visible for at least 8 seconds
//   const MIN_BOOTSTRAP_TIME = 8000;
//   const elapsed = Date.now() - startTime;

//   if (elapsed < MIN_BOOTSTRAP_TIME) {
//     await new Promise(resolve => setTimeout(resolve, MIN_BOOTSTRAP_TIME - elapsed));
//   }

//   return context;
// }

// /**
//  * Serialises the RuntimeContext into a structured string that can be prepended
//  * to the Planner system prompt.
//  */
// export function buildContextString(context: RuntimeContext): string {
//   const sections: string[] = [];

//   if (context.guardRails.trim()) {
//     sections.push(`## Guard Rails\n${context.guardRails.trim()}`);
//   }
//   if (context.skills.trim()) {
//     sections.push(`## Allowed Skills\n${context.skills.trim()}`);
//   }
//   // if (context.availableApi.trim()) {
//   //   sections.push(`## Available APIs\n${context.availableApi.trim()}`);
//   // }
//   if (context.pluginContext.trim()) {
//     sections.push(`## AI Plugin Context\n${context.pluginContext.trim()}`);
//   }

//   if (!sections.length) return '';

//   return (
//     `# RUNTIME CONTEXT (loaded from API server at startup)\n` +
//     `> Follow the Guard Rails and Skills scope strictly for every response.\n\n` +
//     sections.join('\n\n---\n\n')
//   );
// }

// import guardRailsContent from '../../../guard_rails.md?raw';
import skillsContent from '../../../skills.md?raw';
import availableApiContent from '../../../available-api.md?raw';
import pluginContextContent from '../../../ai-plugin-context.md?raw';
import guardRailsContent from '../../../guardrails.md?raw';

export interface RuntimeContext {
  guardRails: string;
  skills: string;
  availableApi: string;
  pluginContext: string;
  loadedAt: number;
}

export async function loadRuntimeContext(): Promise<RuntimeContext> {
  // Files are bundled at build time — loading is synchronous and instant.
  // The animated timing for the bootstrap loader is handled in index.ts.
  const context: RuntimeContext = {
    guardRails: guardRailsContent,
    skills: skillsContent,
    availableApi: availableApiContent,
    pluginContext: pluginContextContent,
    loadedAt: Date.now(),
  };
  return context;
}

export function buildContextString(context: RuntimeContext): string {
  const sections: string[] = [];

  if (context.guardRails.trim()) {
    sections.push(`## Guard Rails\n${context.guardRails.trim()}`);
  }

  if (context.skills.trim()) {
    sections.push(`## Allowed Skills\n${context.skills.trim()}`);
  }

  if (context.availableApi.trim()) {
    sections.push(`## Available APIs\n${context.availableApi.trim()}`);
  }

  if (context.pluginContext.trim()) {
    sections.push(`## AI Plugin Context\n${context.pluginContext.trim()}`);
  }

  if (!sections.length) {
    return '';
  }

  return (
    `# RUNTIME CONTEXT (bundled with extension)\n` +
    `> Follow the Guardrails, Allowed Skills, Available APIs, and AI Plugin Context strictly for every response.\n\n` +
    sections.join('\n\n---\n\n')
  );
}