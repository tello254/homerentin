import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Maximize2, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import SharedFacilityLightbox from '@/components/SharedFacilityLightbox';
import { propertiesApi, storageApi, type Property, type PropertyImage } from '@/lib/supabase';

interface PropertyFormModalProps {
  property: Property | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (property: Property) => void;
  userPhone: string;
}

const MAX_SHARED_IMAGES = 10;

const PropertyFormModal = ({ property, isOpen, onClose, onSave, userPhone }: PropertyFormModalProps) => {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [distance, setDistance] = useState('');
  const [description, setDescription] = useState('');
  const [rules, setRules] = useState('');
  const [images, setImages] = useState<PropertyImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
    phase: 'preparing' | 'uploading';
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setViewerIndex(null);
    setName(property?.name || '');
    setLocation(property?.location || '');
    setDistance(property?.distance_from_campus || '');
    setDescription(property?.description || '');
    setRules(property?.rules_pending ?? property?.rules ?? '');
    setImages(property?.shared_images_pending ?? property?.shared_images ?? []);
  }, [isOpen, property]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    const remaining = Math.max(0, MAX_SHARED_IMAGES - images.length);
    if (remaining === 0) {
      setError(`You can upload up to ${MAX_SHARED_IMAGES} shared property photos.`);
      return;
    }

    const files = selectedFiles.slice(0, remaining);
    setUploading(true);
    setError(
      selectedFiles.length > remaining
        ? `Only ${remaining} more shared photo${remaining === 1 ? '' : 's'} can be added.`
        : null
    );
    setUploadProgress({ done: 0, total: files.length, phase: 'preparing' });

    try {
      const { urls, errors } = await storageApi.uploadImages(files, setUploadProgress);
      if (urls.length > 0) {
        setImages((prev) => [...prev, ...urls.map((url) => ({ url, caption: '' }))]);
      }
      if (errors.length > 0) {
        setError(
          `${errors.length} photo${errors.length === 1 ? '' : 's'} failed to upload. Please try again.`
        );
      }
    } catch {
      setError('Failed to upload the photos. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const setCaption = (index: number, caption: string) => {
    setImages((prev) => prev.map((image, i) => (i === index ? { ...image, caption } : image)));
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('Property name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (property) {
        // Once approved, rules and shared photos keep their previously
        // approved version until an admin approves the new ones.
        const updates = property.verification
          ? {
              name: name.trim(),
              location: location.trim(),
              distance_from_campus: distance.trim(),
              description: description.trim(),
              rules_pending: rules,
              shared_images_pending: images,
              pending_review: true,
            }
          : {
              name: name.trim(),
              location: location.trim(),
              distance_from_campus: distance.trim(),
              description: description.trim(),
              rules,
              shared_images: images,
            };

        const { data, error: updateError } = await propertiesApi.updateProperty(property.id, updates);
        if (updateError) throw updateError;
        onSave(data as Property);
      } else {
        const { data, error: createError } = await propertiesApi.createProperty({
          user_phone: userPhone,
          name: name.trim(),
          location: location.trim(),
          distance_from_campus: distance.trim(),
          description: description.trim(),
          rules,
          shared_images: images,
        });
        if (createError) throw createError;
        onSave(data as Property);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the property.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{property ? 'Edit property page' : 'Add a rental property'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          {property?.verification && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Rules and shared photos will stay on the currently approved version until an admin approves your edits. Rooms stay live meanwhile.
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="property-name">Property name</Label>
              <Input
                id="property-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Blessed Apartments"
                required
              />
            </div>
            <div>
              <Label htmlFor="property-location">General area</Label>
              <Input
                id="property-location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Nyanchwa, Kisii"
              />
            </div>
            <div>
              <Label htmlFor="property-distance">Distance from campus</Label>
              <Input
                id="property-distance"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                placeholder="e.g. 0.4 km"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="property-description">Short description</Label>
              <Textarea
                id="property-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What makes this property a good place to live?"
                className="min-h-[70px]"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="property-rules">Property rules</Label>
            <Textarea
              id="property-rules"
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              placeholder={'e.g.\nNo loud music after 10pm\nVisitors leave by 8pm\nRent due on the 5th\nNo subletting'}
              className="min-h-[110px]"
            />
            <p className="mt-1 text-xs text-gray-500">
              These rules are shown to renters after admin approval.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label>Shared facilities photos</Label>
              <span className="text-xs text-gray-500">{images.length}/{MAX_SHARED_IMAGES}</span>
            </div>
            <p className="mb-2 mt-1 text-xs text-gray-500">
              Borehole, water tank, gate, pavement, shared toilets, etc. These belong to the property page, not individual rooms.
            </p>

            {images.length > 0 && (
              <div className="mb-3 grid grid-cols-2 gap-3">
                {images.map((image, index) => (
                  <div key={`${image.url}-${index}`} className="overflow-hidden rounded-xl border bg-gray-50">
                    <div className="relative aspect-[4/3]">
                      <img
                        src={image.url}
                        alt={image.caption || `Shared facility ${index + 1}`}
                        className="h-full w-full cursor-zoom-in object-cover"
                        onClick={() => setViewerIndex(index)}
                        title="View photo full size"
                      />
                      <span className="pointer-events-none absolute bottom-1 left-1 rounded-md bg-black/55 p-1.5 text-white">
                        <Maximize2 className="h-3.5 w-3.5" />
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => removeImage(index)}
                        className="absolute right-1 top-1 h-7 w-7 bg-black/50 text-white hover:bg-black/70"
                        aria-label="Remove photo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Input
                      value={image.caption || ''}
                      onChange={(e) => setCaption(index, e.target.value)}
                      placeholder="Caption e.g. Borehole"
                      className="rounded-none border-x-0 border-b-0 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleUpload}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || images.length >= MAX_SHARED_IMAGES}
              className="w-full"
            >
              {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
              {uploading
                ? uploadProgress
                  ? uploadProgress.phase === 'preparing'
                    ? `Preparing ${uploadProgress.done}/${uploadProgress.total}…`
                    : `Uploading ${uploadProgress.done}/${uploadProgress.total}…`
                  : 'Preparing photos…'
                : 'Add shared photos'}
            </Button>
            <p className="mt-1 text-center text-[11px] text-gray-500">
              Select several photos at once from your gallery.
            </p>
          </div>

          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || uploading} className="bg-kisu-green text-white hover:bg-kisu-green-dark">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {property ? 'Save changes' : 'Create property'}
            </Button>
          </div>
        </form>

        <SharedFacilityLightbox
          images={images}
          index={viewerIndex ?? 0}
          open={viewerIndex !== null}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      </DialogContent>
    </Dialog>
  );
};

export default PropertyFormModal;
