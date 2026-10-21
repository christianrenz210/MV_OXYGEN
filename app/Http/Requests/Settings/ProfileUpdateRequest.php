<?php

namespace App\Http\Requests\Settings;

use App\Models\User;
use App\Rules\PersonName;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ProfileUpdateRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            // The email cannot be changed here: it is the sign-in and where the
            // login and reset codes go, so a stolen session could otherwise take
            // the account over by pointing it at another inbox.
            'name' => ['required', 'string', 'max:255', new PersonName()],
        ];
    }
}
