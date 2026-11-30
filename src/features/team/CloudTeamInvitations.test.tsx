import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import { CloudTeamInvitations } from './CloudTeamInvitations';
vi.mock('@/services/team-invitation.service',()=>({
 inviteRoles:['sales','inventory','accounts','viewer','admin'],
 teamInvitationService:{list:vi.fn().mockResolvedValue([])},teamInviteLink:vi.fn(),
}));
describe('safe invitation defaults',()=>{
 it('starts read-only and explains administrator privileges before any invitation',()=>{
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  render(<QueryClientProvider client={client}><CloudTeamInvitations orgId="org" userId="user"/></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Invite member'}));
  expect(screen.getByLabelText('Team role')).toHaveValue('viewer');
  fireEvent.change(screen.getByLabelText('Team role'),{target:{value:'admin'}});
  expect(screen.getByText(/Administrator is broad workspace access/)).toBeVisible();
 });
});
