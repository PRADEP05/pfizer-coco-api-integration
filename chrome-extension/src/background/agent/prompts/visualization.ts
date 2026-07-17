import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { BasePrompt } from './base';
import type { AgentContext } from '@src/background/agent/types';
import { visualizationSystemPromptTemplate } from './templates/visualization';

export interface VisualizationPromptInput {
  query: string;
  finalAnswer: string;
}

export class VisualizationPrompt extends BasePrompt {
  private input: VisualizationPromptInput = { query: '', finalAnswer: '' };

  setInput(input: VisualizationPromptInput): void {
    this.input = input;
  }

  getSystemMessage(): SystemMessage {
    return new SystemMessage(visualizationSystemPromptTemplate);
  }

  async getUserMessage(_context: AgentContext): Promise<HumanMessage> {
    void _context;
    const content = `User query:\n${this.input.query}\n\nFinal answer draft:\n${this.input.finalAnswer}`;
    return new HumanMessage(content);
  }
}
