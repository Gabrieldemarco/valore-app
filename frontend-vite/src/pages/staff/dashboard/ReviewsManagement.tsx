import { useCallback, useEffect, useState } from 'react';
import { api, clearApiCache } from '../../../api/client';
import { useDashboard } from './dashboardContext';

interface Review {
  id: number;
  client_name: string;
  rating: number;
  comment: string;
  reply?: string | null;
  approved: boolean;
  created_at: string;
}

export default function ReviewsManagement() {
  const { addToast } = useDashboard();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchReviews = useCallback(async () => {
    const data = await api.getFresh<{ reviews: Review[] }>('/api/tenant/reviews');
    return data.reviews || [];
  }, []);

  const loadReviews = useCallback(async () => {
    try {
      setReviews(await fetchReviews());
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'No se pudieron cargar las reseñas', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, fetchReviews]);

  useEffect(() => {
    let active = true;
    fetchReviews()
      .then(data => {
        if (active) setReviews(data);
      })
      .catch(error => {
        if (active) {
          addToast(error instanceof Error ? error.message : 'No se pudieron cargar las reseñas', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [addToast, fetchReviews]);

  const updateReview = async (review: Review, update: { approved?: boolean; reply?: string }) => {
    try {
      await api.put(`/api/tenant/reviews/${review.id}`, update);
      addToast('Reseña actualizada', 'success');
      clearApiCache();
      await loadReviews();
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'No se pudo actualizar la reseña', 'error');
    }
  };

  const total = reviews.length;
  const published = reviews.filter(review => review.approved);
  const average = published.length
    ? (published.reduce((sum, review) => sum + Number(review.rating), 0) / published.length).toFixed(1)
    : '—';
  const pending = total - published.length;

  return (
    <div className="mt-12">
      <p className="text-muted mb-12">
        {total} reseña{total === 1 ? '' : 's'} · Promedio público {average}/5 · {pending} pendiente{pending === 1 ? '' : 's'}
      </p>
      {loading ? <p className="text-muted">Cargando reseñas…</p> : reviews.length === 0 ? (
        <p className="text-muted">Todavía no recibiste reseñas.</p>
      ) : (
        <div className="flex flex-col gap-12">
          {reviews.map(review => (
            <article key={review.id} className="glass-panel p-16">
              <div className="flex justify-between flex-wrap gap-8">
                <strong>{review.client_name}</strong>
                <span aria-label={`${review.rating} de 5 estrellas`} style={{ color: '#d6a84f' }}>
                  {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                </span>
              </div>
              <p className="my-8" style={{ whiteSpace: 'pre-wrap' }}>{review.comment || 'Sin comentario'}</p>
              <small className="text-muted">
                {new Date(review.created_at).toLocaleDateString()} · {review.approved ? 'Publicada' : 'Pendiente'}
              </small>
              {review.reply && <p className="mt-8"><strong>Tu respuesta: </strong>{review.reply}</p>}
              <div className="flex flex-wrap gap-8 mt-12">
                <button className="dash-btn dash-btn-secondary" onClick={() => void updateReview(review, { approved: !review.approved })}>
                  {review.approved ? 'Ocultar' : 'Aprobar y publicar'}
                </button>
                <button className="dash-btn dash-btn-secondary" onClick={() => {
                  const reply = window.prompt('Escribí una respuesta pública para esta reseña:', review.reply || '');
                  if (reply !== null) void updateReview(review, { reply: reply.trim() });
                }}>
                  {review.reply ? 'Editar respuesta' : 'Responder'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
