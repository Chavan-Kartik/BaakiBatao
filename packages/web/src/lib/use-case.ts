import type { GetCaseResponse } from '@fc/contracts';
import { loadRulepackV1 } from '@fc/rulepack';
import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { buildCaseView, type CaseView } from './case';

/** One case from the API, and its view once there is a result to look at. */
export function useCase(caseId: string): { data: GetCaseResponse | null; view: CaseView | null; error: string | null } {
  const [data, setData] = useState<GetCaseResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    api.getCase(caseId).then(
      (c) => !gone && setData(c),
      (e: Error) => !gone && setError(e.message),
    );
    return () => {
      gone = true;
    };
  }, [caseId]);

  const view = useMemo(
    () =>
      data?.status === 'COMPLETE' && data.input && data.reconstruction
        ? buildCaseView(data.input, data.reconstruction, loadRulepackV1())
        : null,
    [data],
  );
  return { data, view, error };
}
