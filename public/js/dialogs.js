import { h, icon } from "./dom.js";
import { photoUrl, uploadPhoto } from "./photo.js";

function show(content, label) {
  const dialog = h("dialog", { "aria-label": label }, content);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export function confirmDialog(message, actionLabel = "Delete") {
  return new Promise((resolve) => {
    const dialog = show(
      h("form", { method: "dialog", class: "form" },
        h("p", {}, message),
        h("div", { class: "form-actions" },
          h("button", { class: "button", value: "no", autofocus: true }, "Cancel"),
          h("button", { class: "button danger", value: "yes" }, actionLabel))),
      message,
    );
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"));
  });
}

/* ---------- Fields: each returns { element, read } ---------- */

function photoField(field, value) {
  let photoId = value ?? null;
  let file = null;
  let previewUrl = null;
  const input = h("input", { type: "file", accept: "image/*", class: "visually-hidden" });
  const preview = h("div", { class: "photo-preview" });
  const pick = h("label", { class: "button photo-pick" }, input, h("span"));
  const remove = h("button", { type: "button", class: "button", onclick: () => choose(null) }, "Remove photo");

  function choose(next) {
    file = next;
    photoId = null;
    refresh();
  }
  function refresh() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = file ? URL.createObjectURL(file) : null;
    const source = previewUrl ?? (photoId && photoUrl(photoId));
    preview.replaceChildren(...(source ? [h("img", { src: source, alt: "Chosen photo" })] : []));
    pick.lastChild.textContent = source ? "Change photo" : "Add a photo";
    remove.hidden = !source;
  }
  input.addEventListener("change", () => input.files[0] && choose(input.files[0]));
  refresh();

  return {
    element: h("div", { class: "field" }, h("span", { class: "field-label" }, field.label), preview,
      h("div", { class: "button-row" }, pick, remove)),
    async read() {
      // The id is kept so that a retry after an error does not upload the photo again.
      if (file && !photoId) photoId = await uploadPhoto(file);
      return photoId;
    },
  };
}

function inputField(field, value) {
  const common = { name: field.name, required: field.required, maxlength: field.max, placeholder: field.placeholder,
    autocomplete: field.autocomplete ?? "off" };
  let input;
  if (field.options) {
    input = h("select", { name: field.name }, field.options.map(([key, label]) => h("option", { value: key }, label)));
  } else if (field.type === "textarea") {
    input = h("textarea", { ...common, rows: field.rows ?? 3 });
  } else {
    input = h("input", { ...common, type: field.type ?? "text", min: field.min, maxlength: field.type === "number" ? null : field.max,
      max: field.type === "number" ? field.max : null, minlength: field.minlength,
      inputmode: field.type === "number" ? "numeric" : null, autocapitalize: field.autocapitalize });
  }
  if (value !== undefined && value !== null) input.value = value;
  return {
    element: h("label", { class: field.half ? "field half" : "field" }, h("span", { class: "field-label" }, field.label), input),
    read: () => (field.type === "number" ? Number(input.value) : input.value),
  };
}

/*
  Builds a form from a list of fields. onSubmit gets { name: value }; an error it throws is shown in the form.
  remove: { question, run } adds a Delete button.
*/
export function buildForm({ fields, values = {}, submitLabel = "Save", onSubmit, onCancel, remove }) {
  const controls = fields.map((field) => {
    const value = values[field.name];
    if (field.control) return { name: field.name, ...field.control(value) };
    return { name: field.name, ...(field.type === "photo" ? photoField : inputField)(field, value) };
  });
  const error = h("p", { class: "form-error", role: "alert", hidden: true });
  const submit = h("button", { class: "button primary" }, submitLabel);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = "Saving…";
    error.hidden = true;
    try {
      const result = {};
      for (const control of controls) result[control.name] = await control.read();
      await onSubmit(result);
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
  }

  async function handleRemove() {
    if (submit.disabled || !(await confirmDialog(remove.question))) return;
    submit.disabled = true;
    try {
      await remove.run();
    } catch (problem) {
      error.textContent = problem.message;
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  }

  return h("form", { class: "form", onsubmit: handleSubmit },
    h("div", { class: "fields" }, controls.map((control) => control.element)),
    error,
    h("div", { class: "form-actions" },
      remove && h("button", { type: "button", class: "text-button delete", onclick: handleRemove }, "Delete"),
      onCancel && h("button", { type: "button", class: "button", onclick: onCancel }, "Cancel"),
      submit));
}

export function openForm({ title, onSubmit, remove, ...options }) {
  const form = buildForm({
    ...options,
    onCancel: () => dialog.close(),
    async onSubmit(values) {
      await onSubmit(values);
      dialog.close();
    },
    remove: remove && {
      ...remove,
      async run() {
        await remove.run();
        dialog.close();
      },
    },
  });
  const dialog = show([h("h2", {}, title), form], title);
}

export const addButton = (label, onclick, key) =>
  h("button", { type: "button", class: "button add", onclick, key }, icon("plus"), label);
