import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { userApi } from '@/lib/supabase';

interface SourceLinkProps {
  userPhone?: string | null;
  className?: string;
}

/**
 * Public link from a sourced room to the sourcer's own collection page.
 * Looks up the uploader by phone because rooms only store the phone number.
 */
const SourceLink = ({ userPhone, className = '' }: SourceLinkProps) => {
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUsername(null);
    if (!userPhone || !userPhone.replace(/\D/g, '')) return;

    userApi.getUserByPhoneKey(userPhone).then(({ data }) => {
      if (!cancelled && data?.username) setUsername(data.username);
    });

    return () => {
      cancelled = true;
    };
  }, [userPhone]);

  if (!username) return null;

  return (
    <Link
      to={`/u/${encodeURIComponent(username)}`}
      className={`flex items-center gap-3 rounded-xl border border-purple-100 bg-purple-50/60 p-3 transition-colors hover:bg-purple-50 ${className}`}
    >
      <span className="rounded-lg bg-white p-2 text-purple-700">
        <Users className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-gray-900">
          More rooms by {username}
        </span>
        <span className="block text-xs text-gray-500">
          Other independent rooms sourced by this HomeRentin partner.
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-purple-600" />
    </Link>
  );
};

export default SourceLink;
