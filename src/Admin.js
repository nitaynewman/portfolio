import React, { useState, useRef, useEffect } from "react";
import "./Admin.css";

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
  title: "",
  git_url: "",
  paragraph: "",
  url: "",
  video: null,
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

export default function AdminAddProject() {
  const [adminPassword, setAdminPassword] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" });
  // React Native: existing apps, and the one being edited (null = adding a new app)
  const [nativeProjects, setNativeProjects] = useState([]);
  const [editingId, setEditingId] = useState(null);

  const isReactNative = formData.project_type === "React_Projects" && formData.category === "React_Native_Apps";

  useEffect(() => {
    if (!adminPassword || !isReactNative) return;
    fetch(`${API_BASE_URL}/data/react/React_Native_Apps`)
      .then((r) => r.json())
      .then((d) => setNativeProjects(d.React_Native_Apps || []))
      .catch(() => setNativeProjects([]));
  }, [adminPassword, isReactNative]);

  if (!adminPassword) {
    return <AdminPasswordGate onAuthenticated={setAdminPassword} />;
  }

  const isSecurity = formData.project_type === "Security_Projects";
  const editingProject = editingId ? nativeProjects.find((p) => p.id === editingId) : null;
  const editingMedia = (() => {
    try {
      const parsed = JSON.parse(editingProject?.video || "{}");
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
  })();

  const selectNativeProject = (e) => {
    const id = e.target.value ? Number(e.target.value) : null;
    setEditingId(id);
    const p = nativeProjects.find((x) => x.id === id);
    let links = {};
    try {
      const m = JSON.parse(p?.video || "{}");
      if (m && !Array.isArray(m)) links = m;
    } catch (_) {}
    setFormData((prev) => ({
      ...prev,
      title: p?.title || "",
      git_url: p?.git_url || "",
      paragraph: p?.paragraph || "",
      url: p?.url || "",
      google_play_url: links.google_play || "",
      app_store_url: links.app_store || "",
      nativeImages: [],
      nativeIcon: null,
    }));
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === "project_type" || name === "category") setEditingId(null);
    setFormData((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "project_type" ? { category: "", customCategory: "", selectedTags: [], tags: "" } : {}),
      ...(name === "category" ? { customCategory: "", selectedTags: [], tags: "" } : {}),
    }));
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
    setFormData((prev) => ({ ...prev, [name]: e.target.files[0] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ text: "", type: "" });

    try {
      const body = new FormData();
      let endpoint = "";

      if (isSecurity) {
        body.append("title", formData.title);
        body.append("paragraph", formData.paragraph);
        body.append("link", formData.link || "");
        body.append("tags", formData.tags || "");
        if (formData.image) body.append("image", formData.image);
        endpoint = `${API_BASE_URL}/data/security/${formData.category}`;
      } else if (isReactNative) {
        body.append("title", formData.title);
        body.append("git_url", formData.git_url);
        body.append("paragraph", formData.paragraph);
        body.append("url", formData.url || "");
        body.append("google_play_url", formData.google_play_url || "");
        body.append("app_store_url", formData.app_store_url || "");
        formData.nativeImages.forEach((img, i) => body.append(`image${i + 1}`, img));
        if (formData.nativeIcon) body.append("icon", formData.nativeIcon);
        endpoint = editingId
          ? `${API_BASE_URL}/data/react/native/${editingId}`
          : `${API_BASE_URL}/data/react/native`;
      } else {
        body.append("title", formData.title);
        body.append("git_url", formData.git_url);
        body.append("paragraph", formData.paragraph);
        body.append("url", formData.url);
        if (formData.video) body.append("video", formData.video);

        if (formData.project_type === "Python_Projects") {
          const cat = formData.category === "Other" ? formData.customCategory : formData.category;
          endpoint = `${API_BASE_URL}/data/python/${cat}`;
        } else if (formData.project_type === "React_Projects") {
          endpoint = `${API_BASE_URL}/data/react`;
        } else if (formData.project_type === "Js_Projects") {
          endpoint = `${API_BASE_URL}/data/js`;
        }
      }

      const isEdit = isReactNative && editingId;
      const response = await fetch(endpoint, {
        method: isEdit ? "PUT" : "POST",
        headers: { "X-Admin-Password": adminPassword },
        body,
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Failed to save project");

      setMessage({ text: isEdit ? "Project updated successfully!" : "Project added successfully!", type: "success" });
      if (isReactNative) {
        // stay on React Native, refresh the list of existing apps
        setFormData({ ...EMPTY_FORM, project_type: "React_Projects", category: "React_Native_Apps" });
        setEditingId(null);
        fetch(`${API_BASE_URL}/data/react/React_Native_Apps`)
          .then((r) => r.json())
          .then((d) => setNativeProjects(d.React_Native_Apps || []))
          .catch(() => {});
        localStorage.removeItem("cache_react_projects");
      } else {
        setFormData(EMPTY_FORM);
      }
      e.target.reset();
    } catch (error) {
      setMessage({ text: error.message || "Failed to add project", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  const hasCategories =
    formData.project_type === "Python_Projects" ||
    formData.project_type === "React_Projects" ||
    formData.project_type === "Security_Projects";

  return (
    <div className="admin-container">
      <h1>Add New Project</h1>

      {message.text && (
        <div className={`message ${message.type}`}>{message.text}</div>
      )}

      <form onSubmit={handleSubmit} className="project-form">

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
          <>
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
                {PROJECT_CATEGORIES[formData.project_type].map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "React_Native_Apps" ? "React Native Apps" : cat}
                  </option>
                ))}
              </select>
            </div>

            {isReactNative && (
              <div className="form-group">
                <label htmlFor="native_existing">Add or edit</label>
                <select id="native_existing" value={editingId || ""} onChange={selectNativeProject}>
                  <option value="">+ Add a new app</option>
                  {nativeProjects.map((p) => (
                    <option key={p.id} value={p.id}>Edit: {p.title}</option>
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
          </>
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
              <input
                type="file"
                id="image"
                name="image"
                onChange={handleFileChange}
                accept="image/*"
              />
              {formData.image && (
                <small style={{ marginTop: "5px", color: "#666" }}>
                  Selected: {formData.image.name}
                </small>
              )}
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

            {isReactNative ? (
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
                {editingProject && (editingMedia.images.length > 0 || editingMedia.icon) && (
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
            ) : (
              <div className="form-group">
                <label htmlFor="video">Video File *</label>
                <input
                  type="file"
                  id="video"
                  name="video"
                  onChange={handleFileChange}
                  accept="video/*"
                  required
                />
                {formData.video && (
                  <small style={{ marginTop: "5px", color: "#666" }}>
                    Selected: {formData.video.name}
                  </small>
                )}
              </div>
            )}
          </>
        )}

        <button type="submit" className="submit-btn" disabled={loading}>
          {isReactNative && editingId
            ? (loading ? "Saving..." : "Save Changes")
            : (loading ? "Adding Project..." : "Add Project")}
        </button>
      </form>
    </div>
  );
}
