import type { ViewProps } from 'react-native';

import { AnimatedCard } from '@/components/ui/AnimatedCard';

type Props = ViewProps & {
  /** "elevated" (default) has a soft shadow; "tinted" uses the soft green fill; "glass" is frosted. */
  tone?: 'elevated' | 'flat' | 'tinted' | 'glass';
  /** Position in a list, for the staggered entrance. */
  index?: number;
  /** Fade/slide in when first shown. Default true. */
  animate?: boolean;
  entrance?: 'slide' | 'pop';
};

/** Standard card. Fades and slides in (or just fades, with Reduce Motion). */
export function Card(props: Props) {
  return <AnimatedCard {...props} />;
}
