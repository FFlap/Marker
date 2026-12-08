import { StyleSheet } from 'react-native';
import { SectionHeading } from '@/components/ui/primitives';

/** A title page's section heading: the shared heading, spaced for the page's sections. */
export function SectionHeader({ title }: { title: string }) {
  return <SectionHeading title={title} style={styles.header} />;
}

const styles = StyleSheet.create({ header: { minHeight: 28, marginTop: 32, marginBottom: 14 } });
