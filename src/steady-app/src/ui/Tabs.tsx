import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, space, textAlpha, type } from '../theme/nocturne';

/**
 * Abas de uma tela — troca o conteúdo exibido, não um valor de formulário
 * (para isso existe `Choice`). A aba ativa é marcada por sublinhado accent.
 */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={s.bar}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[s.tab, selected && s.tabSelected]}
          >
            <Text style={[s.label, selected && s.labelSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: textAlpha.rule, marginBottom: space[6] },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabSelected: { borderBottomColor: color.accent },
  label: { fontSize: type.body, color: textAlpha.muted },
  labelSelected: { color: color.accent },
});
