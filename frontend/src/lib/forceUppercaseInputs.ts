/**
 * Fuerza mayúsculas en inputs/textarea de toda la app (valor real + caret).
 * Excepciones: password, email, url, tel, number, date/time, file, checkbox, etc.
 * Escape: data-allow-lowercase="true" o class "allow-lowercase".
 *
 * SearchableSelect ya uppercased por defecto; esto cubre el resto de .form-input.
 */

const EXEMPT_INPUT_TYPES = new Set([
  'password',
  'email',
  'url',
  'tel',
  'number',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
  'file',
  'checkbox',
  'radio',
  'hidden',
  'range',
  'color',
  'submit',
  'button',
  'reset',
  'image',
]);

function isExempt(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el.disabled || el.readOnly) return true;
  if (el.dataset.allowLowercase === 'true') return true;
  if (el.classList.contains('allow-lowercase')) return true;
  if (el instanceof HTMLInputElement && EXEMPT_INPUT_TYPES.has(el.type)) return true;
  return false;
}

function notifyReact(el: HTMLInputElement | HTMLTextAreaElement, previousValue: string): void {
  const tracker = (el as HTMLInputElement & { _valueTracker?: { setValue: (v: string) => void } })
    ._valueTracker;
  if (tracker) tracker.setValue(previousValue);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function applyUppercase(el: HTMLInputElement | HTMLTextAreaElement): void {
  const previous = el.value;
  const next = previous.toUpperCase();
  if (previous === next) return;

  const start = el.selectionStart;
  const end = el.selectionEnd;

  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(el, next);

  notifyReact(el, previous);

  if (start != null && end != null) {
    const restore = () => {
      if (document.activeElement !== el) return;
      try {
        el.setSelectionRange(start, end);
      } catch {
        /* type=number no soporta selectionRange */
      }
    };
    queueMicrotask(restore);
    requestAnimationFrame(restore);
  }
}

export function installForceUppercaseInputs(): void {
  if (typeof document === 'undefined') return;
  const flag = '__mantecForceUppercaseInstalled';
  if ((document as Document & { [k: string]: unknown })[flag]) return;
  (document as Document & { [k: string]: unknown })[flag] = true;

  document.addEventListener(
    'input',
    (event) => {
      const el = event.target;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
      if (isExempt(el)) return;
      applyUppercase(el);
    },
    true
  );
}
