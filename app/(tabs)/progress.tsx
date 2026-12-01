import { Heading, Screen, EmptyState } from '@/components/AppUI';

export default function ProgressScreen() {
  return <Screen>
    <Heading eyebrow="YOUR HISTORY" title="Progress" subtitle="A clear view of consistency and training volume." />
    <EmptyState title="Your first trend starts here" body="Finish a few sessions to build your workout history. The next progress slice will add weekly summaries and lift trends without estimating calories burned." />
  </Screen>;
}
