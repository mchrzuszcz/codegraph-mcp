import { formatName } from './utils';
import { Button } from '@/components/Button';
import lodash from 'lodash';

export function main(): void {
  const name = formatName('world');
  console.log(`Hello, ${name}!`);
}
