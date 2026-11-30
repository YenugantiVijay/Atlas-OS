import crypto from 'node:crypto';
export async function runAal2SecurityAcceptance({
  client, orgAId, ownerAId, withRoleContext, recordTest,
}) {
  const { rows: hookRows } = await client.query(`
    SELECT EXISTS (
      SELECT 1
      FROM pg_db_role_setting AS setting
      CROSS JOIN LATERAL unnest(setting.setconfig) AS cfg(setting)
      WHERE setting.setrole = 'authenticator'::regrole
        AND cfg.setting = 'pgrst.db_pre_request=public.require_workspace_aal2'
    ) AS configured
  `);
  recordTest(
    'MFA-01',
    'Authenticated Data API pre-request requires AAL2',
    hookRows[0]?.configured === true,
    'authenticator role uses the workspace AAL2 request guard'
  );

  let aal1Denied = false;
  try {
    await withRoleContext(client, { role: 'authenticated', userId: ownerAId, aal: 'aal1' }, async () => {
      await client.query('SELECT public.require_workspace_aal2()');
    });
  } catch (error) {
    aal1Denied = error.code === '42501';
  }
  recordTest(
    'MFA-02',
    'AAL1 authenticated RPC requests are rejected',
    aal1Denied,
    aal1Denied ? 'SQLSTATE 42501' : 'AAL1 request was not rejected'
  );

  await withRoleContext(client, { role: 'authenticated', userId: ownerAId, aal: 'aal2' }, async () => {
    await client.query('SELECT public.require_workspace_aal2()');
    const { rows } = await client.query(
      'SELECT count(*)::integer AS visible FROM public.memberships WHERE organization_id = $1 AND user_id = $2',
      [orgAId, ownerAId]
    );
    recordTest(
      'MFA-03',
      'AAL2 authenticated users retain organization access',
      rows[0]?.visible === 1,
      `Visible memberships: ${rows[0]?.visible ?? 'unknown'}`
    );

    const { rows: storageRows } = await client.query(
      "SELECT count(*)::integer AS visible FROM storage.objects WHERE bucket_id = 'mfa-test' AND name = 'mfa-test.txt'"
    );
    recordTest(
      'MFA-04',
      'AAL2 authenticated users retain storage access',
      storageRows[0]?.visible === 1,
      `Visible test objects: ${storageRows[0]?.visible ?? 'unknown'}`
    );
  });

  await withRoleContext(client, { role: 'authenticated', userId: ownerAId, aal: 'aal1' }, async () => {
    const { rows } = await client.query(
      'SELECT count(*)::integer AS visible FROM public.memberships WHERE organization_id = $1 AND user_id = $2',
      [orgAId, ownerAId]
    );
    recordTest(
      'MFA-05',
      'AAL1 authenticated users cannot read tenant tables',
      rows[0]?.visible === 0,
      `Visible memberships: ${rows[0]?.visible ?? 'unknown'}`
    );

    const { rows: storageRows } = await client.query(
      "SELECT count(*)::integer AS visible FROM storage.objects WHERE bucket_id = 'mfa-test' AND name = 'mfa-test.txt'"
    );
    recordTest(
      'MFA-06',
      'AAL1 authenticated users cannot read storage objects',
      storageRows[0]?.visible === 0,
      `Visible test objects: ${storageRows[0]?.visible ?? 'unknown'}`
    );

    let storageWriteDenied = false;
    try {
      await client.query(
        "INSERT INTO storage.objects (bucket_id, name) VALUES ('mfa-test', 'aal1-denied.txt')"
      );
    } catch (error) {
      storageWriteDenied = error.code === '42501';
    }
    recordTest(
      'MFA-07',
      'AAL1 authenticated users cannot write storage objects',
      storageWriteDenied,
      storageWriteDenied ? 'SQLSTATE 42501' : 'AAL1 storage write was not rejected'
    );
  });
  // The browser cannot extend access by refreshing a token or opening another tab.
  const cases = [
    ['DAILY-01','A session younger than 24 hours is accepted',"interval '23 hours 59 minutes'",ownerAId,null,true],
    ['DAILY-02','A session at the 24-hour boundary is rejected',"interval '24 hours'",ownerAId,null,false],
    ['DAILY-03','A refreshed token cannot extend a 25-hour session',"interval '25 hours'",ownerAId,null,false],
    ['DAILY-04','A session belonging to another user is rejected',"interval '1 hour'",crypto.randomUUID(),null,false],
    ['DAILY-05','A server-revoked deadline is rejected',"interval '1 hour'",ownerAId,'2000-01-01',false],
    ['DAILY-06','Future-dated sessions cannot extend access',"interval '-1 hour'",ownerAId,null,false],
  ];
  for(const [id,label,age,user,notAfter,allowed] of cases){
    const sessionId=crypto.randomUUID();
    await client.query(`INSERT INTO auth.sessions(id,user_id,created_at,not_after) VALUES($1,$2,statement_timestamp()-${age},$3)`,[sessionId,user,notAfter]);
    let accepted=false,code;
    try {
      await withRoleContext(client,{role:'authenticated',userId:ownerAId},async()=>{
        await client.query("SELECT set_config('request.jwt.claims', (auth.jwt() || jsonb_build_object('session_id',$1::text,'iat',extract(epoch from now())))::text,false)",[sessionId]);
        await client.query('SELECT public.require_workspace_aal2()'); accepted=true;
      });
    }catch(error){code=error.code;}
    recordTest(id,label,allowed?accepted:!accepted&&code==='PT401',`accepted=${accepted}; code=${code??'none'}`);
    await client.query('DELETE FROM auth.sessions WHERE id=$1',[sessionId]);
  }
  for(const sessionId of [null,'malformed',crypto.randomUUID()]){
    let denied=false;
    try{await withRoleContext(client,{role:'authenticated',userId:ownerAId},async()=>{
      await client.query("SELECT set_config('request.jwt.claims',(auth.jwt() || jsonb_build_object('session_id',$1::text))::text,false)",[sessionId]);
      await client.query('SELECT public.require_workspace_aal2()');
    });}catch(error){denied=error.code==='PT401';}
    recordTest('DAILY-07','Missing, malformed or deleted sessions fail closed',denied,String(sessionId));
  }

}
