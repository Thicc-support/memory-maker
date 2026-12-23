import { Upload, X, Loader2 } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { MAX_CAST_SIZE, type CastMember } from "@shared/cast";

type CastRow = CastMember & { url: string; saved: boolean; retention: "delete" | "save" };

interface PhotoUploadProps {
  label: string;
  description: string;
  onPhotosChange?: (urls: string[]) => void;
  onCastChange?: (cast: CastMember[]) => void;
  initialUploadIds?: string[];
}

export function PhotoUpload({ label, description, onPhotosChange, onCastChange, initialUploadIds = [] }: PhotoUploadProps) {
  const [cast, setCast] = useState<CastRow[]>(initialUploadIds.map((id) => ({
    uploadId: id,
    name: "Saved person",
    role: "character",
    url: `/api/uploads/${id}`,
    saved: true,
    retention: "save",
  })));
  const [retention, setRetention] = useState<"delete" | "save">("delete");
  const [personName, setPersonName] = useState("");
  const [personRole, setPersonRole] = useState("");
  const [saved, setSaved] = useState<Array<{ id: string; personLabel: string; image: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const publish = (next: CastRow[]) => {
    setCast(next);
    onPhotosChange?.(next.map((person) => person.url));
    onCastChange?.(next.map(({ uploadId, name, role }) => ({ uploadId, name, role })));
  };

  useEffect(() => {
    fetch("/api/saved-photos", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : []))
      .then((people: Array<{ id: string; personLabel: string; image: string }>) => {
        setSaved(people);
        if (initialUploadIds.length === 0) return;
        const next = initialUploadIds.slice(0, MAX_CAST_SIZE).map((id) => {
          const person = people.find((item) => item.id === id);
          return {
            uploadId: id,
            name: person?.personLabel || "Saved person",
            role: person?.personLabel || "character",
            url: person?.image || `/api/uploads/${id}`,
            saved: true,
            retention: "save" as const,
          };
        });
        publish(next);
      })
      .catch(() => setSaved([]));
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;
    if (cast.length >= MAX_CAST_SIZE) {
      setError(`This book can include up to ${MAX_CAST_SIZE} people.`);
      return;
    }

    setUploading(true);
    setError(null);
    const formData = new FormData();
    formData.append("retention", retention);
    formData.append("personLabel", personName.trim() || "New person");
    formData.append("photos", selectedFiles[0]);

    try {
      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message || "Upload failed. Please try a JPEG, PNG, WebP, or GIF under 10MB.");
        return;
      }
      const uploads = await res.json();
      const uploaded = uploads[0];
      publish([...cast, {
        uploadId: uploaded.id,
        name: personName.trim() || uploaded.personLabel || "New person",
        role: personRole.trim() || "character",
        url: uploaded.retention === "save" ? uploaded.path : `/api/uploads/${uploaded.id}`,
        saved: uploaded.retention === "save",
        retention,
      }]);
      setPersonName("");
      setPersonRole("");
    } catch (err) {
      console.error("Upload failed:", err);
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removePerson = async (index: number) => {
    const person = cast[index];
    publish(cast.filter((_, i) => i !== index));
    if (!person || person.saved || person.retention === "save") return;
    await fetch(`/api/uploads/${person.uploadId}`, { method: "DELETE", credentials: "include" }).catch(() => {});
  };

  return (
    <div className="w-full">
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} data-testid="input-photo-upload" />
      <div className="mb-2">
        <h4 className="font-bold text-sm">{label}</h4>
        <p className="text-xs text-muted-foreground">{description}</p>
        <p className="text-xs text-muted-foreground mt-1">Cast limit: {MAX_CAST_SIZE} cast members. {cast.length} selected.</p>
        {error && <p className="text-xs text-destructive mt-1">{error}</p>}
      </div>

      {saved.length > 0 && (
        <div className="mb-3">
          <p className="text-xs font-bold mb-2">My Cast</p>
          <div className="flex flex-wrap gap-2">
            {saved.map((person) => (
              <button
                key={person.id}
                type="button"
                disabled={cast.length >= MAX_CAST_SIZE || cast.some((member) => member.uploadId === person.id)}
                className="border rounded-lg p-1 text-xs disabled:opacity-40"
                onClick={() => publish([...cast, {
                  uploadId: person.id,
                  name: person.personLabel,
                  role: person.personLabel || "character",
                  url: person.image,
                  saved: true,
                  retention: "save",
                }])}
              >
                <img src={person.image} alt="" className="w-12 h-12 object-cover rounded" />
                <span>{person.personLabel}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2 mb-3">
        {cast.map((person, index) => (
          <div key={person.uploadId} className="flex gap-2 items-center border rounded-lg p-2">
            <img src={person.url} alt="" className="w-10 h-10 object-cover rounded" />
            <div className="flex-1">
              <input
                value={person.name}
                onChange={(event) => publish(cast.map((member, i) => i === index ? { ...member, name: event.target.value } : member))}
                className="w-full border rounded px-2 py-1 text-xs mb-1"
                aria-label="Character name"
              />
              <input
                value={person.role}
                onChange={(event) => publish(cast.map((member, i) => i === index ? { ...member, role: event.target.value } : member))}
                className="w-full border rounded px-2 py-1 text-xs"
                aria-label="Character role"
              />
              {!person.saved && (
                <label className="flex gap-1 text-xs mt-1">
                  <input
                    type="checkbox"
                    checked={person.retention === "save"}
                    onChange={async (event) => {
                      const nextRetention = event.target.checked ? "save" : "delete";
                      await fetch(`/api/uploads/${person.uploadId}/retention`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ retention: nextRetention, personLabel: person.name }),
                      });
                      publish(cast.map((member, i) => i === index ? { ...member, retention: nextRetention, saved: nextRetention === "save" } : member));
                    }}
                  />
                  Save this photo to my account
                </label>
              )}
            </div>
            <button type="button" onClick={() => removePerson(index)} aria-label="Remove cast member"><X size={14} /></button>
          </div>
        ))}
      </div>

      {cast.length < MAX_CAST_SIZE && (
        <div className="border rounded-xl p-3 space-y-2">
          <p className="text-xs font-bold">Add a new cast member</p>
          <input value={personName} onChange={(event) => setPersonName(event.target.value)} placeholder="Name" className="w-full border rounded px-2 py-1 text-xs" />
          <input value={personRole} onChange={(event) => setPersonRole(event.target.value)} placeholder="Role, such as Dad or Grandma" className="w-full border rounded px-2 py-1 text-xs" />
          <label className="flex gap-2 text-xs items-start">
            <input type="radio" checked={retention === "delete"} onChange={() => setRetention("delete")} />
            <span>Delete my photos right after my illustrations are made</span>
          </label>
          <label className="flex gap-2 text-xs items-start">
            <input type="radio" checked={retention === "save"} onChange={() => setRetention("save")} />
            <span>Save my photos to my account so I can make more books without re-uploading</span>
          </label>
          <button type="button" onClick={() => inputRef.current?.click()} className="text-xs font-bold text-primary" data-testid="button-add-photo">
            {uploading ? <Loader2 size={16} className="animate-spin" /> : <span className="inline-flex items-center gap-1"><Upload size={14} /> Upload photo</span>}
          </button>
        </div>
      )}
    </div>
  );
}
