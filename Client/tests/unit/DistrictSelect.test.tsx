import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DistrictSelect from '../../src/components/DistrictSelect';

describe('DistrictSelect component', () => {
  it('renders placeholder when empty and displays selected district by key or bn name', () => {
    const { rerender } = render(
      <DistrictSelect value="" onChange={vi.fn()} label="জেলা" placeholder="জেলা নির্বাচন করুন" />
    );
    expect(screen.getByText('জেলা নির্বাচন করুন')).toBeInTheDocument();

    rerender(<DistrictSelect value="Dhaka" onChange={vi.fn()} />);
    expect(screen.getByText('ঢাকা')).toBeInTheDocument();
    expect(screen.getByText('(Dhaka)')).toBeInTheDocument();
  });

  it('filters districts by English or Bangla query and emits Bengali district name on select', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<DistrictSelect value="" onChange={handleChange} />);

    await user.click(screen.getByRole('button'));
    const searchInput = screen.getByPlaceholderText(/Search district in English/i);

    await user.type(searchInput, 'Cumilla');
    expect(screen.getByText('কুমিল্লা')).toBeInTheDocument();

    await user.click(screen.getByText('কুমিল্লা'));
    expect(handleChange).toHaveBeenCalledWith('কুমিল্লা');
  });

  it('shows empty state on unmatched search and supports clearing selection', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<DistrictSelect value="ঢাকা" onChange={handleChange} error="জেলা আবশ্যক" />);
    expect(screen.getByText('জেলা আবশ্যক')).toBeInTheDocument();

    await user.click(screen.getByTitle('Clear selection'));
    expect(handleChange).toHaveBeenCalledWith('');

    await user.click(screen.getAllByRole('button')[0]);
    const searchInput = screen.getByPlaceholderText(/Search district in English/i);
    await user.type(searchInput, 'Atlantis');
    expect(screen.getByText(/কোন জেলা পাওয়া যায়নি/)).toBeInTheDocument();
  });

  it('does not open dropdown when disabled', async () => {
    const user = userEvent.setup();
    render(<DistrictSelect value="" onChange={vi.fn()} disabled />);

    const trigger = screen.getByRole('button');
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(screen.queryByPlaceholderText(/Search district in English/i)).not.toBeInTheDocument();
  });
});
