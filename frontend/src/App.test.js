import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LoginForm from './Paginas/LoginForm';
import api from './api';

jest.mock('./api', () => ({
  __esModule: true,
  default: {
    post: jest.fn(),
  },
}));

test('muestra estado de carga mientras se procesa el login', async () => {
  api.post.mockImplementation(
    () =>
      new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            data: {
              token: 'abc123',
              user: {
                nombre: 'Admin',
                email: 'admin@correo.com',
                rol: 'administrador',
              },
            },
          });
        }, 50);
      })
  );

  render(
    <MemoryRouter>
      <LoginForm />
    </MemoryRouter>
  );

  fireEvent.change(screen.getByPlaceholderText('Correo electrónico'), {
    target: { value: 'admin@correo.com' },
  });
  fireEvent.change(screen.getByPlaceholderText('Contraseña'), {
    target: { value: '12345678' },
  });

  // Esperar a que la validación habilite el botón antes de hacer clic
  const boton = screen.getByRole('button', { name: /ingresar/i });
  await waitFor(() => expect(boton).toBeEnabled());
  fireEvent.click(boton);

  // react-hook-form valida de forma asíncrona: hay que esperar el cambio
  expect(await screen.findByRole('button', { name: /iniciando/i })).toBeDisabled();

  await waitFor(() => {
    expect(api.post).toHaveBeenCalledWith('/usuarios/login', {
      email: 'admin@correo.com',
      password: '12345678',
    });
  });
});
