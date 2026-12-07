import { deepCloneElement } from '../elements/BaseElement';
import type { BaseElement } from './types';

export interface TransactionState {
  id: string;
  initialElements: BaseElement[];
  initialSelectedIds: string[];
  label?: string;
  startedAt: number;
}

export class TransactionManager {
  private active: TransactionState | null = null;

  begin(
    elements: BaseElement[],
    selectedIds: string[],
    label?: string,
  ): string {
    if (this.active) {
      throw new Error(`Active transaction already open (${this.active.id})`);
    }
    const id = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.active = {
      id,
      initialElements: elements.map((el) => deepCloneElement(el)),
      initialSelectedIds: [...selectedIds],
      label,
      startedAt: Date.now(),
    };
    return id;
  }

  getActive(): TransactionState | null {
    return this.active;
  }

  isActive(): boolean {
    return this.active !== null;
  }

  commit(): TransactionState | null {
    const tx = this.active;
    this.active = null;
    return tx;
  }

  rollback(): TransactionState | null {
    const tx = this.active;
    this.active = null;
    return tx;
  }
}
