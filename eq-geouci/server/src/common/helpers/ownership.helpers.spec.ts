import { ForbiddenException } from '@nestjs/common';
import { Role } from '../../generated/prisma/enums.js';
import { assertOwner, isManager } from './ownership.helpers.js';

describe('ownership helpers', () => {
  const owner = { id: 'user-1', role: Role.user };
  const otherUser = { id: 'user-2', role: Role.user };
  const manager = { id: 'manager-1', role: Role.manager };

  it('identifica al rol administrativo', () => {
    expect(isManager(manager)).toBe(true);
    expect(isManager(owner)).toBe(false);
  });

  it('permite al creador del recurso', () => {
    expect(() => assertOwner(owner.id, owner)).not.toThrow();
  });

  it('permite a un administrador modificar cualquier recurso', () => {
    expect(() => assertOwner(owner.id, manager)).not.toThrow();
  });

  it('rechaza a otro usuario autenticado', () => {
    expect(() => assertOwner(owner.id, otherUser)).toThrow(
      ForbiddenException,
    );
  });

  it('usa el mensaje personalizado', () => {
    expect(() =>
      assertOwner(owner.id, otherUser, 'No puedes editar esto'),
    ).toThrow('No puedes editar esto');
  });
});
