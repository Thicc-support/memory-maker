import { Upload, X, Loader2 } from "lucide-react";
import { useState, useRef, useEffect } from "react";

interface PhotoUploadProps {
  label: string;
  description: string;
  onPhotosChange?: (urls: string[]) => void;
  initialUploadIds?: string[];
}

export function PhotoUpload({ label, description, onPhotosChange, initialUploadIds = [] }: PhotoUploadProps) {
  const [files, setFiles] = useState<string[]>(initialUploadIds.map((id) => `/api/uploads/${id}`));
  const [uploadIds, setUploadIds] = useState<string[]>(initialUploadIds);
  const [retention, setRetention] = useState<"delete" | "save">("delete");
  const [personLabel, setPersonLabel] = useState("");
  const [saved, setSaved] = useState<Array<{ id: string; personLabel: string; image: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/saved-photos", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : []))
      .then((people) => {
        setSaved(people);
        if (initialUploadIds.length > 0) {
          onPhotosChange?.(initialUploadIds.map((id) => `/api/uploads/${id}`));
        }
      })
      .catch(() => setSaved([]));
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files;
    if (!selectedFiles || selectedFiles.length === 0) return;

    setUploading(true);
    setError(null);
    const formData = new FormData();
    formData.append("retention", retention);
    if (personLabel.trim()) formData.append("personLabel", personLabel.trim());
    for (let i = 0; i < selectedFiles.length; i++) {
      formData.append("photos", selectedFiles[i]);
    }

    try {
      const res = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
        credentials: "include",
      });

      if (res.ok) {
        const uploads = await res.json();
        const urls = uploads.map((u: any) => u.path);
        const newFiles = [...files, ...urls];
        setFiles(newFiles);
        setUploadIds((prev) => [...prev, ...uploads.map((u: any) => u.id)]);
        onPhotosChange?.(newFiles);
      } else {
        const data = await res.json().catch(() => null);
        setError(data?.message || "Upload failed. Please try a JPEG, PNG, WebP, or GIF under 10MB.");
      }
    } catch (err) {
      console.error("Upload failed:", err);
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const removeFile = async (index: number) => {
    const url = files[index];
    const uploadId = url.split("/").pop();
    const newFiles = files.filter((_, i) => i !== index);
    setFiles(newFiles);
    onPhotosChange?.(newFiles);

    if (!uploadId) return;
    try {
      await fetch(`/api/uploads/${uploadId}`, {
        method: "DELETE",
        credentials: "include",
      });
    } catch (err) {
      console.error("Failed to delete reference image:", err);
    }
  };

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleUpload}
        data-testid="input-photo-upload"
      />
      <div className="mb-2">
        <h4 className="font-bold text-sm">{label}</h4>
        <p className="text-xs text-muted-foreground">{description}</p>
        {error && <p className="text-xs text-destructive mt-1">{error}</p>}
      </div>

      <fieldset className="mb-3 space-y-2">
        <legend className="text-xs font-bold mb-1">What should happen to these photos?</legend>
        <label className="flex gap-2 text-xs items-start">
          <input type="radio" name="photo-retention" checked={retention === "delete"} onChange={() => setRetention("delete")} />
          <span>Delete my photos right after my illustrations are made</span>
        </label>
        <label className="flex gap-2 text-xs items-start">
          <input type="radio" name="photo-retention" checked={retention === "save"} onChange={() => setRetention("save")} />
          <span>Save my photos to my account so I can make more books without re-uploading</span>
        </label>
        {retention === "save" && (
          <input
            value={personLabel}
            onChange={(event) => setPersonLabel(event.target.value)}
            placeholder="Name or label for this person"
            className="w-full border rounded-md px-2 py-1 text-xs"
          />
        )}
        {uploadIds.length > 0 && (
          <button
            type="button"
            className="text-xs underline"
            onClick={async () => {
              const next = retention === "delete" ? "save" : "delete";
              setRetention(next);
              await Promise.all(uploadIds.map((id) => fetch(`/api/uploads/${id}/retention`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ retention: next, personLabel }),
              })));
            }}
          >
            Switch this book's photo choice before generation
          </button>
        )}
      </fieldset>

      {saved.length > 0 && (
        <div className="mb-3">
          <p className="text-xs font-bold mb-2">Saved people</p>
          <div className="flex flex-wrap gap-2">
            {saved.map((person) => (
              <button
                key={person.id}
                type="button"
                className="border rounded-lg p-1 text-xs"
                onClick={() => {
                  const url = `/api/uploads/${person.id}`;
                  if (files.includes(url)) return;
                  const next = [...files, url];
                  setFiles(next);
                  setUploadIds((prev) => [...prev, person.id]);
                  onPhotosChange?.(next);
                }}
              >
                <img src={person.image} alt="" className="w-12 h-12 object-cover rounded" />
                <span>{person.personLabel}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {files.map((url, i) => (
          <div key={i} className="relative aspect-square rounded-xl overflow-hidden group border border-border">
            <img src={url} alt="Character reference" className="w-full h-full object-cover" />
            <button
              onClick={() => removeFile(i)}
              className="absolute top-1 right-1 bg-black/50 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
              data-testid={`button-remove-photo-${i}`}
            >
              <X size={12} />
            </button>
          </div>
        ))}

        {files.length < 5 && (
          <div
            onClick={() => inputRef.current?.click()}
            className="aspect-square rounded-xl border-2 border-dashed border-muted-foreground/20 hover:border-primary/50 hover:bg-primary/5 flex flex-col items-center justify-center cursor-pointer transition-colors"
            data-testid="button-add-photo"
          >
            {uploading ? (
              <Loader2 size={24} className="animate-spin text-primary" />
            ) : (
              <>
                <div className="w-10 h-10 rounded-full bg-secondary text-primary-foreground flex items-center justify-center mb-2">
                  <Upload size={18} />
                </div>
                <span className="text-xs font-bold text-primary">Upload reference image</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
