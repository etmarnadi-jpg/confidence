// 6.18 Inputs: text input, textarea and select, 48px tall (textarea min 120px),
// --t2, radius 6, body 16px (stops iOS zoom), placeholder --faint. Label above
// in the mono label style (8px gap); help or error under it in mono 12px. An
// error reads "Check: <message>" (FULL-BUILD-SPEC §1.4, validation_failed).
import type { ComponentChildren, JSX } from "preact";
import { cls } from "../lib/cls";
import "./Field.css";

type FieldProps = {
  label: string;
  id: string;
  help?: ComponentChildren;
  error?: string | null;
  children: ComponentChildren;
  hideLabel?: boolean;
  /**
   * Fix round 1 (R1-18): the error is a whole sentence of its own (the code screen's "That
   * code is not right. 4 tries left."): no "Check:" before it, and read out when it appears.
   */
  sentence?: boolean;
};

export function Field({ label, id, help, error, children, hideLabel, sentence }: FieldProps) {
  return (
    <div class="fl">
      <label class={cls("mono", hideLabel && "vh")} for={id}>
        {label}
      </label>
      {children}
      {error ? (
        <p class="fe" id={`${id}-msg`} role={sentence ? "alert" : undefined}>
          {sentence ? error : `Check: ${error}`}
        </p>
      ) : help ? (
        <p class="fh" id={`${id}-msg`}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "value" | "id"> & { id: string; value: string; onValue: (v: string) => void; invalid?: boolean };

export function Input({ id, value, onValue, invalid, class: c, ...rest }: InputProps) {
  return (
    <input
      id={id}
      class={cls("in", c as string)}
      value={value}
      aria-invalid={invalid || undefined}
      aria-describedby={`${id}-msg`}
      onInput={(e) => onValue((e.currentTarget as HTMLInputElement).value)}
      {...rest}
    />
  );
}

type AreaProps = Omit<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "id"> & { id: string; value: string; onValue: (v: string) => void; invalid?: boolean };

export function Textarea({ id, value, onValue, invalid, class: c, ...rest }: AreaProps) {
  return (
    <textarea
      id={id}
      class={cls("in", c as string)}
      value={value}
      aria-invalid={invalid || undefined}
      aria-describedby={`${id}-msg`}
      onInput={(e) => onValue((e.currentTarget as HTMLTextAreaElement).value)}
      {...rest}
    />
  );
}

type SelectProps = { id: string; value: string; onValue: (v: string) => void; options: Array<{ value: string; label: string }> };

export function Select({ id, value, onValue, options }: SelectProps) {
  return (
    <select id={id} class="in" value={value} aria-describedby={`${id}-msg`} onChange={(e) => onValue((e.currentTarget as HTMLSelectElement).value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
