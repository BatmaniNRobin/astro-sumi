type StoredCatPhoto = {
  id: string;
  cat: string;
  name: string;
  type: string;
  blob: Blob;
  createdAt: number;
};

const DB_NAME = "sumi-cat-gallery";
const DB_VERSION = 1;
const STORE_NAME = "photos";
const NEW_CAT_VALUE = "__new__";

const form = document.querySelector<HTMLFormElement>("#cat-upload-form");
const catSelect = document.querySelector<HTMLSelectElement>("#cat-select");
const newCatField = document.querySelector<HTMLElement>("#new-cat-field");
const newCatInput = document.querySelector<HTMLInputElement>("#new-cat-name");
const fileInput = document.querySelector<HTMLInputElement>("#cat-photos");
const statusMessage = document.querySelector<HTMLElement>("#upload-status");
const gallery = document.querySelector<HTMLElement>("#cat-gallery");
const emptyState = document.querySelector<HTMLElement>("#empty-gallery");
const submitButton = document.querySelector<HTMLButtonElement>("#cat-upload-submit");

const objectUrls: string[] = [];

function slugify(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "cat"
  );
}

function setStatus(message: string, isError = false): void {
  if (!statusMessage) return;

  statusMessage.textContent = message;
  if (isError) {
    statusMessage.dataset.error = "";
  } else {
    delete statusMessage.dataset.error;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("cat", "cat", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open the cat photo database."));
  });
}

async function savePhotos(photos: StoredCatPhoto[]): Promise<void> {
  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);

      for (const photo of photos) {
        store.put(photo);
      }

      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error("Could not save the cat photos."));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error("Saving the cat photos was aborted."));
    });
  } finally {
    database.close();
  }
}

async function getPhotos(): Promise<StoredCatPhoto[]> {
  const database = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).getAll();

      request.onsuccess = () => resolve(request.result as StoredCatPhoto[]);
      request.onerror = () =>
        reject(request.error ?? new Error("Could not read the cat photos."));
    });
  } finally {
    database.close();
  }
}

async function deletePhoto(id: string): Promise<void> {
  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);

      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error("Could not remove the cat photo."));
    });
  } finally {
    database.close();
  }
}

function toggleNewCatField(): void {
  if (!catSelect || !newCatField || !newCatInput) return;

  const isNewCat = catSelect.value === NEW_CAT_VALUE;
  newCatField.hidden = !isNewCat;
  newCatInput.required = isNewCat;
}

function updateCount(section: Element): void {
  const count = section.querySelector<HTMLElement>("[data-photo-count]");
  if (!count) return;

  const total = section.querySelectorAll(".photo-card").length;
  count.textContent = `${total} ${total === 1 ? "photo" : "photos"}`;
}

function updateEmptyState(): void {
  if (!emptyState) return;

  emptyState.hidden = document.querySelector(".photo-card") !== null;
}

function insertSectionSorted(section: HTMLElement, catName: string): void {
  if (!gallery) return;

  const sections = Array.from(
    gallery.querySelectorAll<HTMLElement>("[data-cat-section]"),
  );
  const nextSection = sections.find((existing) => {
    const existingName = existing.dataset.catName ?? "";
    return catName.localeCompare(existingName, undefined, { sensitivity: "base" }) < 0;
  });

  gallery.insertBefore(section, nextSection ?? null);
}

function createCatSection(key: string, catName: string): HTMLElement {
  const section = document.createElement("section");
  section.className = "cat-section";
  section.id = `cat-${key}`;
  section.dataset.catSection = "";
  section.dataset.dynamicCat = "";
  section.dataset.catKey = key;
  section.dataset.catName = catName;

  const header = document.createElement("div");
  header.className = "cat-section__header";

  const title = document.createElement("h2");
  title.textContent = catName;

  const count = document.createElement("p");
  count.className = "label";
  count.dataset.photoCount = "";

  header.append(title, count);

  const grid = document.createElement("div");
  grid.className = "photo-grid";
  grid.dataset.photoGrid = "";

  section.append(header, grid);
  insertSectionSorted(section, catName);

  return section;
}

function findOrCreateCatSection(catName: string): HTMLElement | null {
  const key = slugify(catName);
  const existing = document.querySelector<HTMLElement>(`[data-cat-key="${key}"]`);
  if (existing) return existing;

  return gallery ? createCatSection(key, catName) : null;
}

function createPhotoCard(photo: StoredCatPhoto): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = "photo-card photo-card--local";

  const image = document.createElement("img");
  const objectUrl = URL.createObjectURL(photo.blob);
  objectUrls.push(objectUrl);
  image.src = objectUrl;
  image.alt = photo.name.replace(/\.[^/.]+$/, "") || `${photo.cat} photo`;
  image.loading = "lazy";

  const caption = document.createElement("figcaption");

  const captionText = document.createElement("span");
  captionText.textContent = image.alt;

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "photo-card__remove";
  removeButton.textContent = "Remove";
  removeButton.addEventListener("click", () => {
    if (!window.confirm("Remove this uploaded cat photo from this browser?")) return;

    void deletePhoto(photo.id)
      .then(renderStoredPhotos)
      .then(() => setStatus("Photo removed."))
      .catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : "Could not remove the photo.", true);
      });
  });

  caption.append(captionText, removeButton);
  figure.append(image, caption);

  return figure;
}

function syncCatOptions(catNames: string[]): void {
  if (!catSelect) return;

  for (const option of catSelect.querySelectorAll("option[data-dynamic-option]")) {
    option.remove();
  }

  const newCatOption = catSelect.querySelector(`option[value="${NEW_CAT_VALUE}"]`);
  const existingValues = new Set(Array.from(catSelect.options, (option) => option.value));

  for (const catName of catNames.sort((a, b) => a.localeCompare(b))) {
    if (existingValues.has(catName)) continue;

    const option = document.createElement("option");
    option.value = catName;
    option.textContent = catName;
    option.dataset.dynamicOption = "";
    catSelect.insertBefore(option, newCatOption);
    existingValues.add(catName);
  }
}

async function renderStoredPhotos(): Promise<void> {
  if (!gallery) return;

  for (const url of objectUrls.splice(0)) {
    URL.revokeObjectURL(url);
  }

  for (const card of gallery.querySelectorAll(".photo-card--local")) {
    card.remove();
  }
  for (const section of gallery.querySelectorAll("[data-dynamic-cat]")) {
    section.remove();
  }

  const photos = (await getPhotos()).sort((a, b) => b.createdAt - a.createdAt);
  const catNames = new Set<string>();

  for (const photo of photos) {
    const section = findOrCreateCatSection(photo.cat);
    const grid = section?.querySelector("[data-photo-grid]");
    if (!grid) continue;

    catNames.add(photo.cat);
    grid.append(createPhotoCard(photo));
  }

  syncCatOptions(Array.from(catNames));

  for (const section of gallery.querySelectorAll("[data-cat-section]")) {
    updateCount(section);
  }
  updateEmptyState();
}

async function handleSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  if (!catSelect || !newCatInput || !fileInput || !submitButton) return;

  const files = Array.from(fileInput.files ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
  const catName =
    catSelect.value === NEW_CAT_VALUE ? newCatInput.value.trim() : catSelect.value;

  if (!catName) {
    setStatus("Name the cat before adding photos.", true);
    newCatInput.focus();
    return;
  }

  if (files.length === 0) {
    setStatus("Choose at least one image file.", true);
    fileInput.focus();
    return;
  }

  submitButton.disabled = true;
  setStatus("Adding photos…");

  try {
    const photos = files.map((file) => ({
      id: crypto.randomUUID(),
      cat: catName,
      name: file.name,
      type: file.type,
      blob: file,
      createdAt: Date.now(),
    }));

    await savePhotos(photos);
    form?.reset();
    toggleNewCatField();
    await renderStoredPhotos();

    if (Array.from(catSelect.options).some((option) => option.value === catName)) {
      catSelect.value = catName;
      toggleNewCatField();
    }

    setStatus(
      `${photos.length} ${photos.length === 1 ? "photo" : "photos"} added to ${catName}.`,
    );
  } catch (error: unknown) {
    setStatus(error instanceof Error ? error.message : "Could not add the photos.", true);
  } finally {
    submitButton.disabled = false;
  }
}

if (form && catSelect && newCatInput && fileInput && gallery) {
  catSelect.addEventListener("change", toggleNewCatField);
  form.addEventListener("submit", (event) => void handleSubmit(event as SubmitEvent));
  toggleNewCatField();

  if ("indexedDB" in window) {
    void renderStoredPhotos().catch((error: unknown) => {
      setStatus(
        error instanceof Error ? error.message : "Could not load uploaded cat photos.",
        true,
      );
    });
  } else {
    if (submitButton) submitButton.disabled = true;
    setStatus("This browser does not support local photo uploads.", true);
  }
}
