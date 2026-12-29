import React, { useState, useRef, useEffect, useCallback } from "react";
import "./Admin.css";
import ThumbnailPicker from "./admin/ThumbnailPicker";
import DemoModal from "./components/demo/DemoModal";
import { getDemo, toRawGithubUrl } from "./components/demo/demoUtils";

const API_BASE_URL = process.env.REACT_APP_BACKEND_URL;

const MAX_NATIVE_IMAGES = 6;

function ImageDropZone({ images, onChange }) {
  const inputRef = useRef(null);
  const [previews, setPreviews] = useState([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const urls = images.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [images]);

  const addFiles = (files) => {
    const valid = Array.from(files).filter((f) => f.type.startsWith("image/"));
    onChange((prev) => [...prev, ...valid].slice(0, MAX_NATIVE_IMAGES));
  };

  const remove = (e, idx) => {
    e.stopPropagation();
    onChange((prev) => prev.filter((_, i) => i !== idx));
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const isEmpty = images.length === 0;
  const isFull = images.length >= MAX_NATIVE_IMAGES;

  return (
    <div className="dropzone-wrapper">
      <div
        className={`dropzone-box${dragging ? " dropzone-box--drag" : ""}${isFull ? " dropzone-box--full" : ""}`}
        onClick={() => !isFull && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: "none" }}
          onChange={(e) => addFiles(e.target.files)}
        />

        {isEmpty ? (
          <div className="dropzone-placeholder">
            <span className="dropzone-icon">🖼️</span>
            <p>Drag &amp; drop screenshots here</p>
            <small>or click to browse — up to {MAX_NATIVE_IMAGES} images</small>
          </div>
        ) : (
          <div className="dropzone-grid">
            {previews.map((url, i) => (
              <div key={i} className="dropzone-thumb">
                <img src={url} alt={`screenshot ${i + 1}`} />
                <button type="button" className="dropzone-remove" onClick={(e) => remove(e, i)}>✕</button>
              </div>
            ))}
            {!isFull && (
              <div className="dropzone-add-tile">
                <span>+</span>
              </div>
            )}
          </div>
        )}
      </div>
      <small className="dropzone-count">{images.length} / {MAX_NATIVE_IMAGES} images</small>
    </div>
  );
}

function AdminPasswordGate({ onAuthenticated }) {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (input === process.env.REACT_APP_ADMIN_PASSWORD) {
      onAuthenticated(input);
    } else {
      setError("Incorrect password");
      setInput("");
    }
  };

  return (
    <div className="admin-container">
      <h1>Admin Access</h1>
      <form onSubmit={handleSubmit} className="project-form">
        <div className="form-group">
          <label htmlFor="admin-password">Password</label>
          <input
            type="password"
            id="admin-password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus
            required
          />
        </div>
        {error && <div className="message error">{error}</div>}
        <button type="submit" className="submit-btn">Enter</button>
      </form>
    </div>
  );
}

const EMPTY_FORM = {
  project_type: "Python_Projects",
  category: "",
  customCategory: "",
  moveCategory: "", // Python / Security edit: the category the project is saved in
  title: "",
  git_url: "",
  paragraph: "",
  url: "",
  video: null,
  thumbnail: null,
  removeThumbnail: false,
  // "Try it" demo
  demoType: "",
  demoFiles: "",
  demoUrl: "",
  // React Native
  nativeImages: [],
  nativeIcon: null,
  google_play_url: "",
  app_store_url: "",
  // Security-specific
  link: "",
  tags: "",
  selectedTags: [],
  customTagInput: "",
  image: null,
};

const PROJECT_CATEGORIES = {
  Python_Projects: [
    "AI",
    "API",
    "Automations and Selenium",
    "Flask",
    "webscraping",
    "Tkinter GUI",
    "Games",
    "Microservices",
    "Other",
  ],
  React_Projects: ["React_Apps", "React_Native_Apps"],
  Js_Projects: ["Js_App"],
  Security_Projects: [
    "DevSecOps",
    "Security Automations",
    "Infrastructure Systems",
  ],
};

const SECURITY_TAGS = {
  "DevSecOps": [
    "CI/CD Security", "SAST", "DAST", "Docker", "Kubernetes",
    "GitHub Actions", "Secrets Management", "OWASP", "Vulnerability Scanning",
    "Terraform", "Ansible", "IaC Security", "Container Security",
    "SCA", "Dependency Scanning", "Code Review", "Security Gates",
  ],
  "Security Automations": [
    "Python", "Bash", "PowerShell", "n8n", "Scripting",
    "Log Analysis", "SIEM", "Alerting", "Threat Detection",
    "Incident Response", "API Security", "Selenium", "Task Scheduling",
    "Email Alerts", "Regex", "Webhook", "Data Parsing",
  ],
  "Infrastructure Systems": [
    "Networking", "Cisco", "Firewall", "VPN", "FortiGate",
    "Windows Server", "Active Directory", "Linux", "AWS", "Azure",
    "S3", "IAM", "Zero Trust", "PKI", "TLS/SSL", "DNS",
    "DHCP", "Subnetting", "VLAN", "NAT", "SSH Hardening",
  ],
};

// Which "Try it" kinds each kind of project can have.
const DEMO_OPTIONS = {
  python: [
    { value: "terminal", label: "Terminal: runs the Python code in the visitor's browser" },
    { value: "replay", label: "Recorded run: plays back a terminal recording (.cast)" },
    { value: "embed", label: "Embed a link: a hosted app, Trinket (turtle / GUI games), Replit…" },
  ],
  react: [{ value: "embed", label: "Live site: the app opens inside the page" }],
  js: [{ value: "embed", label: "Live site: the app opens inside the page" }],
  native: [
    { value: "expo", label: "Expo Snack: the app runs in a phone frame" },
    { value: "embed", label: "Embed a link: a web build of the app" },
  ],
};

// The project kind of the current selection (python, react, native, js, security).
function kindOf(form) {
  if (form.project_type === "Python_Projects") return "python";
  if (form.project_type === "Js_Projects") return "js";
  if (form.project_type === "Security_Projects") return "security";
  if (form.project_type === "React_Projects") {
    if (form.category === "React_Native_Apps") return "native";
    if (form.category === "React_Apps") return "react";
  }
  return null;
}

// GET url + how to read the list out of the response, for the projects that can be edited.
function listSource(kind, category) {
  switch (kind) {
    case "python":
      return { url: `${API_BASE_URL}/data/python`, pick: (d) => (category ? d[category] || [] : []) };
    case "react":
      return { url: `${API_BASE_URL}/data/react/React_Apps`, pick: (d) => d.React_Apps || [] };
    case "native":
      return { url: `${API_BASE_URL}/data/react/React_Native_Apps`, pick: (d) => d.React_Native_Apps || [] };
    case "js":
      return { url: `${API_BASE_URL}/data/js`, pick: (d) => d.Js_App || [] };
    case "security":
      return category
        ? { url: `${API_BASE_URL}/data/security/${encodeURIComponent(category)}`, pick: (d) => d[category] || [] }
        : null;
    default:
      return null;
  }
}

function updateUrl(kind, id) {
  return {
    python: `${API_BASE_URL}/data/python/item/${id}`,
    react: `${API_BASE_URL}/data/react/${id}`,
    native: `${API_BASE_URL}/data/react/native/${id}`,
    js: `${API_BASE_URL}/data/js/${id}`,
    security: `${API_BASE_URL}/data/security/item/${id}`,
  }[kind];
}

function parseNativeMedia(raw) {
  try {
    const parsed = JSON.parse(raw || "{}");
    if (Array.isArray(parsed)) return { images: parsed.filter(Boolean), icon: "", google_play: "", app_store: "" };
    return {
      images: (parsed.images || []).filter(Boolean),
      icon: parsed.icon || "",
      google_play: parsed.google_play || "",
      app_store: parsed.app_store || "",
    };
  } catch (_) {
    return { images: [], icon: "", google_play: "", app_store: "" };
  }
}

// The demo the form describes, as the JSON the backend stores ("" = no demo).
function demoFromForm(form) {
  if (!form.demoType) return "";
  if (form.demoType === "terminal") {
    const files = form.demoFiles
      .split(/\s+/)
      .map(toRawGithubUrl)
      .filter(Boolean);
    return files.length ? JSON.stringify({ type: "terminal", files }) : "";
  }
  const url = form.demoUrl.trim();
  return url ? JSON.stringify({ type: form.demoType, url }) : "";
}

function demoToForm(project) {
  const demo = getDemo(project);
  if (!demo) return { demoType: "", demoFiles: "", demoUrl: "" };
  return {
    demoType: demo.type,
    demoFiles: demo.type === "terminal" ? demo.files.join("\n") : "",
    demoUrl: demo.type !== "terminal" ? demo.url : "",
  };
}

function clearSiteCaches() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("cache_"))
      .forEach((k) => localStorage.removeItem(k));
  } catch (_) {}
}

export default function AdminAddProject() {
  const [adminPassword, setAdminPassword] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" });
  // existing projects of the selected kind/category, and the one being edited (null = adding)
  const [items, setItems] = useState([]);
  const [pythonCategories, setPythonCategories] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [previewDemo, setPreviewDemo] = useState(null);
  const formRef = useRef(null);

  const kind = kindOf(formData);
  const category = formData.category === "Other" ? formData.customCategory : formData.category;
  // a brand-new custom category has nothing to edit yet
  const listCategory = formData.category === "Other" ? "" : formData.category;

  const loadItems = useCallback(() => {
    const source = listSource(kind, listCategory);
    if (!source) {
      setItems([]);
      return;
    }
    fetch(source.url)
      .then((r) => r.json())
      .then((d) => {
        if (kind === "python") setPythonCategories(Object.keys(d || {}));
        setItems(source.pick(d || {}));
      })
      .catch(() => setItems([]));
  }, [kind, listCategory]);

  useEffect(() => {
    if (adminPassword) loadItems();
  }, [adminPassword, loadItems]);

  if (!adminPassword) {
    return <AdminPasswordGate onAuthenticated={setAdminPassword} />;
  }

  const isSecurity = kind === "security";
  const isReactNative = kind === "native";
  const hasVideo = kind === "python" || kind === "react" || kind === "js";
  const editing = editingId ? items.find((p) => p.id === editingId) : null;
  const editingMedia = isReactNative ? parseNativeMedia(editing?.video) : null;

  const pythonCategoryList = Array.from(
    new Set([...PROJECT_CATEGORIES.Python_Projects.filter((c) => c !== "Other"), ...pythonCategories])
  );
  const categoryOptions =
    formData.project_type === "Python_Projects" ? [...pythonCategoryList, "Other"] : PROJECT_CATEGORIES[formData.project_type];

  const selectProject = (e) => {
    const id = e.target.value ? Number(e.target.value) : null;
    setEditingId(id);
    setMessage({ text: "", type: "" });
    const p = items.find((x) => x.id === id);
    const media = isReactNative ? parseNativeMedia(p?.video) : null;
    const tags = (p?.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
    setFormData((prev) => ({
      ...prev,
      title: p?.title || "",
      git_url: p?.git_url || "",
      paragraph: p?.paragraph || "",
      url: p?.url || "",
      link: p?.link || "",
      tags: tags.join(", "),
      selectedTags: tags,
      moveCategory: p?.type || "",
      google_play_url: media?.google_play || "",
      app_store_url: media?.app_store || "",
      video: null,
      thumbnail: null,
      removeThumbnail: false,
      image: null,
      nativeImages: [],
      nativeIcon: null,
      ...demoToForm(p),
    }));
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === "project_type" || name === "category") {
      // a new type/category: keep what was typed for a new project, but not an edited project's values
      const wasEditing = !!editingId;
      setEditingId(null);
      setFormData((prev) => ({
        ...(wasEditing ? EMPTY_FORM : prev),
        project_type: name === "project_type" ? value : prev.project_type,
        category: name === "category" ? value : name === "project_type" ? "" : prev.category,
        customCategory: "",
        selectedTags: [],
        tags: "",
        demoType: "",
        demoFiles: "",
        demoUrl: "",
      }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const toggleTag = (tag) => {
    setFormData((prev) => {
      const has = prev.selectedTags.includes(tag);
      const next = has ? prev.selectedTags.filter((t) => t !== tag) : [...prev.selectedTags, tag];
      return { ...prev, selectedTags: next, tags: next.join(", ") };
    });
  };

  const addCustomTag = () => {
    const tag = formData.customTagInput.trim();
    if (!tag || formData.selectedTags.includes(tag)) {
      setFormData((prev) => ({ ...prev, customTagInput: "" }));
      return;
    }
    setFormData((prev) => {
      const next = [...prev.selectedTags, tag];
      return { ...prev, selectedTags: next, tags: next.join(", "), customTagInput: "" };
    });
  };

  const handleFileChange = (e) => {
    const { name } = e.target;
    setFormData((prev) => ({ ...prev, [name]: e.target.files[0] || null }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ text: "", type: "" });

    try {
      const body = new FormData();
      const demo = demoFromForm(formData);
      if (formData.demoType && !demo) throw new Error("Fill in the demo link, or set 'Try it' to None.");
      let endpoint = "";

      body.append("title", formData.title);
      body.append("paragraph", formData.paragraph);

      if (isSecurity) {
        body.append("link", formData.link || "");
        body.append("tags", formData.tags || "");
        if (formData.image) body.append("image", formData.image);
        if (editing && formData.moveCategory) body.append("category", formData.moveCategory);
        endpoint = `${API_BASE_URL}/data/security/${encodeURIComponent(category)}`;
      } else {
        body.append("git_url", formData.git_url);
        body.append("url", formData.url || "");
        if (isReactNative) {
          body.append("google_play_url", formData.google_play_url || "");
          body.append("app_store_url", formData.app_store_url || "");
          formData.nativeImages.forEach((img, i) => body.append(`image${i + 1}`, img));
          if (formData.nativeIcon) body.append("icon", formData.nativeIcon);
          endpoint = `${API_BASE_URL}/data/react/native`;
        } else {
          if (formData.video) body.append("video", formData.video);
          if (formData.thumbnail) body.append("thumbnail", formData.thumbnail);
          if (editing && formData.removeThumbnail && !formData.thumbnail) body.append("remove_thumbnail", "true");
          if (kind === "python") {
            if (editing && formData.moveCategory.trim()) body.append("category", formData.moveCategory.trim());
            endpoint = `${API_BASE_URL}/data/python/${encodeURIComponent(category)}`;
          } else if (kind === "react") {
            endpoint = `${API_BASE_URL}/data/react`;
          } else {
            endpoint = `${API_BASE_URL}/data/js`;
          }
        }
        // only send the demo when it changed, so an edit never touches it by accident
        const original = editing ? demoFromForm({ ...EMPTY_FORM, ...demoToForm(editing) }) : "";
        if (demo !== original) body.append("demo", demo);
      }

      if (editing) endpoint = updateUrl(kind, editing.id);
      const response = await fetch(endpoint, {
        method: editing ? "PUT" : "POST",
        headers: { "X-Admin-Password": adminPassword },
        body,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = typeof result.detail === "string" ? result.detail : JSON.stringify(result.detail || "");
        throw new Error(detail || `Failed to save project (HTTP ${response.status})`);
      }

      setMessage({ text: editing ? "Project updated successfully!" : "Project added successfully!", type: "success" });
      clearSiteCaches();
      setEditingId(null);
      setFormData((prev) => ({
        ...EMPTY_FORM,
        project_type: prev.project_type,
        category: prev.category,
        customCategory: prev.customCategory,
      }));
      formRef.current?.reset();
      loadItems();
    } catch (error) {
      setMessage({ text: error.message || "Failed to save project", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const hasCategories = formData.project_type !== "Js_Projects";
  const canListItems = !!listSource(kind, listCategory) && (kind !== "python" || !!listCategory);

  const demoOptions = DEMO_OPTIONS[kind] || [];
  const demoJson = demoFromForm(formData);

  return (
    <div className="admin-container">
      <h1>{editing ? "Edit Project" : "Add New Project"}</h1>

      {message.text && (
        <div className={`message ${message.type}`}>{message.text}</div>
      )}

      <form ref={formRef} onSubmit={handleSubmit} className="project-form">

        {/* Project Type */}
        <div className="form-group">
          <label htmlFor="project_type">Project Type *</label>
          <select
            id="project_type"
            name="project_type"
            value={formData.project_type}
            onChange={handleInputChange}
            required
          >
            <option value="Python_Projects">Python Projects</option>
            <option value="React_Projects">React Projects</option>
            <option value="Js_Projects">JavaScript Projects</option>
            <option value="Security_Projects">Security Projects</option>
          </select>
        </div>

        {/* Category */}
        {hasCategories && (
          <div className="form-group">
            <label htmlFor="category">Category *</label>
            <select
              id="category"
              name="category"
              value={formData.category}
              onChange={handleInputChange}
              required
            >
              <option value="">Select a category</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === "React_Native_Apps" ? "React Native Apps" : cat === "React_Apps" ? "React Web Apps" : cat}
                </option>
              ))}
            </select>
          </div>
        )}

        {formData.category === "Other" && (
          <div className="form-group">
            <label htmlFor="customCategory">Custom Category *</label>
            <input
              type="text"
              id="customCategory"
              name="customCategory"
              value={formData.customCategory}
              onChange={handleInputChange}
              required
              placeholder="Enter custom category name"
            />
          </div>
        )}

        {/* Add or edit */}
        {canListItems && (
          <div className="form-group admin-mode">
            <label htmlFor="existing">Add or edit</label>
            <select id="existing" value={editingId || ""} onChange={selectProject}>
              <option value="">+ Add a new project</option>
              {items.map((p) => (
                <option key={p.id} value={p.id}>Edit: {p.title}</option>
              ))}
            </select>
            {editing && (
              <small className="admin-hint">
                Editing <b>{editing.title}</b>. Fields you don't change keep their saved values.{" "}
                <button type="button" className="admin-link-btn" onClick={() => selectProject({ target: { value: "" } })}>
                  Cancel editing
                </button>
              </small>
            )}
          </div>
        )}

        {editing && (kind === "python" || isSecurity) && (
          <div className="form-group">
            <label htmlFor="moveCategory">Saved in category</label>
            {isSecurity ? (
              <select id="moveCategory" name="moveCategory" value={formData.moveCategory} onChange={handleInputChange}>
                {PROJECT_CATEGORIES.Security_Projects.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : (
              <>
                <input
                  id="moveCategory"
                  name="moveCategory"
                  list="python-categories"
                  value={formData.moveCategory}
                  onChange={handleInputChange}
                />
                <datalist id="python-categories">
                  {pythonCategoryList.map((c) => <option key={c} value={c} />)}
                </datalist>
              </>
            )}
            <small className="admin-hint">Change it to move the project to another category.</small>
          </div>
        )}

        {/* Title */}
        <div className="form-group">
          <label htmlFor="title">Title *</label>
          <input
            type="text"
            id="title"
            name="title"
            value={formData.title}
            onChange={handleInputChange}
            required
          />
        </div>

        {/* Description */}
        <div className="form-group">
          <label htmlFor="paragraph">Description *</label>
          <textarea
            id="paragraph"
            name="paragraph"
            value={formData.paragraph}
            onChange={handleInputChange}
            required
            rows="5"
          />
        </div>

        {/* Security-specific fields */}
        {isSecurity ? (
          <>
            <div className="form-group">
              <label htmlFor="link">Link (Optional)</label>
              <input
                type="url"
                id="link"
                name="link"
                value={formData.link}
                onChange={handleInputChange}
                placeholder="GitHub, AWS, blog post, or any relevant URL"
              />
            </div>

            {formData.category && SECURITY_TAGS[formData.category] && (
              <div className="form-group">
                <label>Tags</label>
                <div className="tag-chips">
                  {SECURITY_TAGS[formData.category].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`tag-chip${formData.selectedTags.includes(tag) ? " tag-chip--active" : ""}`}
                      onClick={() => toggleTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                  {formData.selectedTags
                    .filter((t) => !SECURITY_TAGS[formData.category].includes(t))
                    .map((tag) => (
                      <button key={tag} type="button" className="tag-chip tag-chip--active" onClick={() => toggleTag(tag)}>
                        {tag}
                      </button>
                    ))}
                </div>
                <div className="custom-tag-row">
                  <input
                    type="text"
                    className="custom-tag-input"
                    placeholder="Add custom tag…"
                    value={formData.customTagInput}
                    onChange={(e) => setFormData((prev) => ({ ...prev, customTagInput: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomTag(); } }}
                  />
                  <button type="button" className="custom-tag-add" onClick={addCustomTag}>
                    Add
                  </button>
                </div>
                {formData.selectedTags.length > 0 && (
                  <small className="tags-preview">
                    Selected: {formData.tags}
                  </small>
                )}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="image">Screenshot / Diagram (Optional)</label>
              {editing?.image && !formData.image && (
                <img className="admin-current-media" src={editing.image} alt="current" />
              )}
              <input
                type="file"
                id="image"
                name="image"
                onChange={handleFileChange}
                accept="image/*"
              />
              {editing?.image && <small className="admin-hint">Choose a new image to replace the current one.</small>}
            </div>
          </>
        ) : (
          <>
            <div className="form-group">
              <label htmlFor="git_url">GitHub URL *</label>
              <input
                type="url"
                id="git_url"
                name="git_url"
                value={formData.git_url}
                onChange={handleInputChange}
                required
                placeholder="https://github.com/..."
              />
            </div>

            <div className="form-group">
              <label htmlFor="url">Project URL (Optional)</label>
              <input
                type="url"
                id="url"
                name="url"
                value={formData.url}
                onChange={handleInputChange}
                placeholder="https://..."
              />
            </div>

            {isReactNative && (
              <>
                <div className="form-group">
                  <label htmlFor="google_play_url">Google Play link (Optional)</label>
                  <input
                    type="url"
                    id="google_play_url"
                    name="google_play_url"
                    value={formData.google_play_url}
                    onChange={handleInputChange}
                    placeholder="https://play.google.com/store/apps/details?id=..."
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="app_store_url">App Store link (Optional)</label>
                  <input
                    type="url"
                    id="app_store_url"
                    name="app_store_url"
                    value={formData.app_store_url}
                    onChange={handleInputChange}
                    placeholder="https://apps.apple.com/app/..."
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="nativeIcon">App Icon (Optional)</label>
                  <input
                    type="file"
                    id="nativeIcon"
                    name="nativeIcon"
                    accept="image/*"
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, nativeIcon: e.target.files[0] || null }))
                    }
                  />
                  {formData.nativeIcon && (
                    <div style={{ marginTop: "10px", display: "flex", alignItems: "center", gap: "10px" }}>
                      <img
                        src={URL.createObjectURL(formData.nativeIcon)}
                        alt="icon preview"
                        style={{ width: "52px", height: "52px", borderRadius: "12px", objectFit: "cover", border: "2px solid #00abf0" }}
                      />
                      <small style={{ color: "#666" }}>{formData.nativeIcon.name}</small>
                    </div>
                  )}
                </div>
                {editing && (editingMedia.images.length > 0 || editingMedia.icon) && (
                  <div className="form-group">
                    <label>Current images</label>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {editingMedia.icon && (
                        <img src={editingMedia.icon} alt="current icon"
                          style={{ width: "52px", height: "52px", borderRadius: "12px", objectFit: "cover" }} />
                      )}
                      {editingMedia.images.map((src, i) => (
                        <img key={i} src={src} alt={`current ${i + 1}`}
                          style={{ height: "90px", borderRadius: "8px", objectFit: "cover" }} />
                      ))}
                    </div>
                    <small style={{ color: "#666" }}>
                      Leave the fields below empty to keep these. New screenshots replace all of them.
                    </small>
                  </div>
                )}
                <div className="form-group">
                  <label>Screenshots (up to {MAX_NATIVE_IMAGES})</label>
                  <ImageDropZone
                    images={formData.nativeImages}
                    onChange={(updater) =>
                      setFormData((prev) => ({
                        ...prev,
                        nativeImages: typeof updater === "function" ? updater(prev.nativeImages) : updater,
                      }))
                    }
                  />
                </div>
              </>
            )}

            {hasVideo && (
              <>
                <div className="form-group">
                  <label htmlFor="video">Video File {editing ? "(Optional)" : "*"}</label>
                  {editing?.video && !formData.video && (
                    <video
                      className="admin-current-media"
                      src={editing.video}
                      poster={editing.thumbnail || undefined}
                      controls
                      preload="none"
                    />
                  )}
                  <input
                    type="file"
                    id="video"
                    name="video"
                    onChange={handleFileChange}
                    accept="video/*"
                    required={!editing}
                  />
                  {editing?.video && <small className="admin-hint">Choose a new video to replace the current one.</small>}
                </div>

                <div className="form-group">
                  <label>Thumbnail</label>
                  <ThumbnailPicker
                    key={editing ? editing.id : "new"}
                    value={formData.thumbnail}
                    onChange={(file) => setFormData((prev) => ({ ...prev, thumbnail: file }))}
                    currentUrl={editing?.thumbnail || ""}
                    removed={formData.removeThumbnail}
                    onRemovedChange={(removed) => setFormData((prev) => ({ ...prev, removeThumbnail: removed }))}
                    videoSource={formData.video || editing?.video || null}
                  />
                </div>
              </>
            )}

            {/* Try it */}
            {demoOptions.length > 0 && (
              <div className="form-group admin-demo">
                <label htmlFor="demoType">"Try it" on the website</label>
                <select id="demoType" name="demoType" value={formData.demoType} onChange={handleInputChange}>
                  <option value="">None</option>
                  {demoOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>

                {formData.demoType === "terminal" && (
                  <>
                    <textarea
                      name="demoFiles"
                      value={formData.demoFiles}
                      onChange={handleInputChange}
                      rows="3"
                      placeholder={"https://github.com/you/repo/blob/main/main.py\nhttps://github.com/you/repo/blob/main/helpers.py"}
                    />
                    <small className="admin-hint">
                      GitHub links to the files, one per line, the file to run first. Data files (.txt, .csv, .json) can
                      be listed too. It runs Python in the browser: terminal programs (input/print), turtle and tkinter /
                      customtkinter windows work. Programs that drive a browser (selenium) or use pygame need the "Embed a
                      link" option; ones that send email or need private keys suit a recorded run.
                    </small>
                  </>
                )}

                {(formData.demoType === "embed" || formData.demoType === "expo" || formData.demoType === "replay") && (
                  <>
                    <input
                      type="url"
                      name="demoUrl"
                      value={formData.demoUrl}
                      onChange={handleInputChange}
                      placeholder={
                        formData.demoType === "expo"
                          ? "https://snack.expo.dev/@you/your-app"
                          : formData.demoType === "replay"
                          ? "https://…/recording.cast"
                          : "https://..."
                      }
                    />
                    <small className="admin-hint">
                      {formData.demoType === "expo"
                        ? "The Snack's link. Visitors get the app running in a phone frame."
                        : formData.demoType === "replay"
                        ? "Link to an asciinema .cast recording (e.g. made with `asciinema rec`). It plays in the site's terminal window."
                        : "The page opens inside the site. Some sites refuse to be embedded; visitors can still open them in a new tab."}{" "}
                      {formData.demoType === "embed" && formData.url && formData.demoUrl !== formData.url && (
                        <button
                          type="button"
                          className="admin-link-btn"
                          onClick={() => setFormData((prev) => ({ ...prev, demoUrl: prev.url }))}
                        >
                          Use the project URL
                        </button>
                      )}
                    </small>
                  </>
                )}

                {demoJson && (
                  <button
                    type="button"
                    className="admin-ghost-btn admin-test-btn"
                    onClick={() => setPreviewDemo({ title: formData.title || "Preview", demo: JSON.parse(demoJson) })}
                  >
                    ▶ Test it
                  </button>
                )}
              </div>
            )}
          </>
        )}

        <button type="submit" className="submit-btn" disabled={loading}>
          {editing
            ? (loading ? "Saving..." : "Save Changes")
            : (loading ? "Adding Project..." : "Add Project")}
        </button>
      </form>

      {previewDemo && <DemoModal project={previewDemo} onClose={() => setPreviewDemo(null)} />}
    </div>
  );
}
