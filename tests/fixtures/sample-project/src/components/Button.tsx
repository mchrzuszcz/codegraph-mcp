import React from 'react';

export function Button({ label }: { label: string }) {
  return <button>{label}</button>;
}

export class ButtonGroup {
  buttons: string[] = [];

  add(label: string): void {
    this.buttons.push(label);
  }
}
