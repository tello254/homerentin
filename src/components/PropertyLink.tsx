import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { propertiesApi, type Property } from '@/lib/supabase';

interface PropertyLinkProps {
  propertyId?: string | null;
  className?: string;
}

/**
 * Small public link from a room to the approved property collection it
 * belongs to. Renders nothing for standalone rooms or unapproved properties.
 */
const PropertyLink = ({ propertyId, className = '' }: PropertyLinkProps) => {
  const [property, setProperty] = useState<Property | null>(null);

  useEffect(() => {
    let cancelled = false;
    setProperty(null);
    if (!propertyId) return;

    propertiesApi.getPropertyById(propertyId).then(({ data }) => {
      if (!cancelled && data?.verification) setProperty(data);
    });

    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  if (!property) return null;

  return (
    <Link
      to={`/property/${encodeURIComponent(property.public_slug)}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-green-100 bg-green-50/60 px-2.5 py-1.5 text-xs font-medium text-kisu-green hover:bg-green-50 ${className}`}
    >
      <Building2 className="h-3.5 w-3.5" />
      More rooms at {property.name}
    </Link>
  );
};

export default PropertyLink;
