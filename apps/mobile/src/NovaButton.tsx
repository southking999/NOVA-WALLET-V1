import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Variant = "primary" | "secondary" | "quiet" | "danger";

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
};

export default function NovaButton({
  label,
  onPress,
  variant = "primary",
  disabled = false
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: "#8AF0C8", borderless: false }}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && styles.pressed,
        disabled && styles.disabled
      ]}
    >
      <View style={styles.content}>
        <Text style={[styles.label, variant === "primary" && styles.primaryLabel, variant === "danger" && styles.dangerLabel]}>
          {label}
        </Text>
        {variant !== "quiet" && (
          <Text style={[styles.chevron, variant === "primary" && styles.primaryChevron]}>›</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 17,
    paddingVertical: 12,
    overflow: "hidden"
  },
  primary: {
    backgroundColor: "#13A979",
    borderColor: "#36D9A4",
    shadowColor: "#13A979",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4
  },
  secondary: {
    backgroundColor: "#0B291E",
    borderColor: "#28694D",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 2
  },
  quiet: {
    backgroundColor: "transparent",
    borderColor: "transparent"
  },
  danger: {
    backgroundColor: "#321C1B",
    borderColor: "#8B4A43"
  },
  content: {
    width: "100%",
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center"
  },
  label: {
    color: "#C7E9D9",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.15,
    textAlign: "center",
    flexShrink: 1
  },
  primaryLabel: {
    color: "#03251A",
    fontWeight: "800"
  },
  dangerLabel: {
    color: "#F1C3BA"
  },
  chevron: {
    position: "absolute",
    right: 0,
    color: "#7DC8A9",
    fontSize: 23,
    lineHeight: 24,
    fontWeight: "400"
  },
  primaryChevron: {
    color: "#06432E"
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }]
  },
  disabled: {
    opacity: 0.48
  }
});
